/**
 * Stage 4 — Validator Agent
 *
 * Two-phase validation:
 *
 * Phase A — Static (no LLM):
 *   1. Extract all CSS var() references from generated code via regex.
 *   2. Cross-reference against the known token registry → hallucination detection.
 *   3. Check that every expected state appears somewhere in the generated code.
 *
 * Phase B — LLM-assisted:
 *   Claude reviews the code for semantic correctness:
 *   - ARIA attribute usage
 *   - Keyboard navigation correctness
 *   - State coverage completeness
 *   - Accessibility score
 *
 * StageOutput.warnings contains raw hallucinated token names (e.g. "--color-foo")
 * so the orchestrator can feed them directly into the next code-gen attempt as
 * banned_tokens — without parsing formatted strings.
 */

import { callWithTool } from '../utils/llm';
import {
  ValidationOutputSchema,
  zodToJsonSchema,
  type ValidatorInput,
  type ValidationOutput,
} from '../utils/schemas';
import { type StageOutput, stageSuccess } from '../utils/stage';
import { PipelineStage } from '../pipeline/pipeline-stage';
import { TOKEN_NAMES, extractTokenRefsFromCode } from '../design-system/tokens';

const TOOL_NAME = 'validate_component';

const SYSTEM_PROMPT = `You are a senior QA engineer and accessibility specialist reviewing React components.
Your role is the VALIDATOR stage of a design-to-code pipeline.

You will receive:
1. The generated React/CSS/TypeScript source files.
2. The list of states that SHOULD be covered.
3. The list of accessibility requirements that SHOULD be addressed.
4. Static analysis results already computed (token compliance, state presence check).

Your job is to assess:
- accessibility_score: "AA-compliant" | "AA-partial" | "A-partial" | "non-compliant"
  (AA-compliant = all WCAG 2.1 AA requirements met; AA-partial = most met with minor gaps)
- issues_found: semantic issues, wrong ARIA usage, missing keyboard handlers, etc.

Be precise and actionable. Do not repeat static analysis findings already provided.
Focus on semantic correctness that static analysis cannot detect.`;

// ── Static analysis ─────────────────────────────────────────────────────────

interface StaticResult {
  unknownTokens: string[];
  knownTokens:   string[];
  missingStates: string[];
  presentStates: string[];
  totalCode:     string;
}

function runStaticAnalysis(input: ValidatorInput): StaticResult {
  const totalCode = input.generated_files.map((f) => f.content).join('\n\n');

  const refs          = extractTokenRefsFromCode(totalCode);
  const unknownTokens = refs.filter((r) => !TOKEN_NAMES.has(r));
  const knownTokens   = refs.filter((r) => TOKEN_NAMES.has(r));

  const presentStates: string[] = [];
  const missingStates: string[] = [];

  for (const state of input.all_expected_states) {
    const keyword  = state.toLowerCase().replace(/\s+/g, '').replace(/-/g, '');
    const codeNorm = totalCode.toLowerCase().replace(/\s+/g, '').replace(/-/g, '');
    if (codeNorm.includes(keyword)) {
      presentStates.push(state);
    } else {
      missingStates.push(state);
    }
  }

  return { unknownTokens, knownTokens, presentStates, missingStates, totalCode };
}

// ── Stage class ───────────────────────────────────────────────────────────────

class ValidatorStageImpl extends PipelineStage<ValidatorInput, ValidationOutput> {
  readonly id = 'validation' as const;

  constructor() { super('validator'); }

  protected startMessage(_input: ValidatorInput): string {
    return 'Validating generated code…';
  }

  protected doneMessage(result: ValidationOutput): string {
    const v = result.validation;
    return (
      `Token compliance: ${v.token_compliance ? 'PASS' : 'FAIL'} | ` +
      `States: ${v.states_coverage} | ` +
      `A11y: ${v.accessibility_score}`
    );
  }

  protected logResult(output: StageOutput<ValidationOutput>): Record<string, unknown> {
    const v = output.result.validation;
    return {
      tokenCompliance: v.token_compliance,
      statesCoverage:  v.states_coverage,
      a11yScore:       v.accessibility_score,
      issuesFound:     v.issues_found,
      hallucinations:  v.hallucinations_caught,
      warnings:        output.warnings,
    };
  }

  protected async execute(input: ValidatorInput): Promise<StageOutput<ValidationOutput>> {
    const static_ = runStaticAnalysis(input);

    if (static_.unknownTokens.length > 0) {
      this.log.warn(
        `Static analysis: ${static_.unknownTokens.length} unknown token(s) detected — ` +
        `these are hallucinations and will trigger re-generation.`,
        { unknownTokens: static_.unknownTokens },
      );
    } else {
      this.log.info('Static analysis: all CSS tokens valid');
    }

    if (static_.missingStates.length > 0) {
      this.log.warn(
        `Static analysis: ${static_.missingStates.length} state(s) not found in generated code`,
        { missingStates: static_.missingStates, presentStates: static_.presentStates },
      );
    }

    const rawOutput = await callWithTool<ValidationOutput>({
      systemPrompt: SYSTEM_PROMPT,
      userMessage:  buildUserMessage(input, static_),
      tool: {
        name:        TOOL_NAME,
        description: 'Output the structured validation report',
        input_schema: {
          type: 'object',
          ...zodToJsonSchema(ValidationOutputSchema),
        } as {
          type: 'object';
          properties: Record<string, unknown>;
          required?: string[];
        },
      },
    });

    let parsed: ValidationOutput;
    try {
      parsed = ValidationOutputSchema.parse(rawOutput);
    } catch (err) {
      this.log.error('Zod validation failed on tool output', {
        topLevelKeys: Object.keys(rawOutput as object),
        raw: rawOutput,
      });
      throw err;
    }

    // Merge static hallucination findings into the LLM report
    const hallucinationMessages = [
      ...static_.unknownTokens.map((t) => `Unknown CSS token: ${t}`),
      ...parsed.validation.hallucinations_caught.filter(
        (h) => !static_.unknownTokens.some((t) => h.includes(t)),
      ),
    ];

    const result: ValidationOutput = {
      validation: {
        ...parsed.validation,
        token_compliance:      static_.unknownTokens.length === 0,
        states_coverage:       `${static_.presentStates.length}/${input.all_expected_states.length}`,
        hallucinations_caught: hallucinationMessages,
      },
    };

    // Expose raw token names as warnings so the orchestrator can ban them without
    // parsing the human-readable hallucination strings.
    return stageSuccess(result, static_.unknownTokens);
  }
}

export const runValidatorAgent = new ValidatorStageImpl();

function buildUserMessage(input: ValidatorInput, static_: StaticResult): string {
  const filesBlock = input.generated_files
    .map((f) => `### ${f.filename}\n\`\`\`\n${f.content}\n\`\`\``)
    .join('\n\n');

  return `Review the following generated React component.

## Static analysis (already computed — do not repeat these findings)
- Token compliance: ${static_.unknownTokens.length === 0 ? 'PASS' : 'FAIL'}
- Unknown tokens detected: ${static_.unknownTokens.length ? static_.unknownTokens.join(', ') : 'none'}
- States found in code: ${static_.presentStates.join(', ') || 'none'}
- States NOT found in code: ${static_.missingStates.join(', ') || 'none'}
- State coverage: ${static_.presentStates.length}/${input.all_expected_states.length}

## Expected states
${input.all_expected_states.map((s) => `- ${s}`).join('\n')}

## Accessibility requirements to verify
${input.accessibility_gaps.map((g) => `- ${g}`).join('\n') || '- (none)'}

## Generated files
${filesBlock}

Assess accessibility_score and list any semantic issues_found. Output via the tool.`;
}
