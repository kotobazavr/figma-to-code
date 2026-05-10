/**
 * Stage 3 — Code Generator Agent
 *
 * Generates production-ready React + TypeScript component files:
 *   - *.tsx          — component with full state handling
 *   - *.module.css   — CSS Modules using only design-system tokens
 *   - *.types.ts     — all TypeScript types and interfaces
 *
 * Receives an optional `banned_tokens` list to prevent re-generation
 * of previously hallucinated CSS variable names.
 */

import { callWithTool } from '../utils/llm';
import { CodeGenerationOutputSchema, zodToJsonSchema, type CodeGeneratorInput, type CodeGenerationOutput } from '../utils/schemas';
import { stageSuccess, type StageOutput } from '../utils/stage';
import { PipelineStage } from '../pipeline/pipeline-stage';
import { formatTokensForPrompt, TOKENS } from '../design-system/tokens';
import { formatComponentsForPrompt } from '../design-system/components';

const MAX_TOKENS_CODE_GEN = Number(process.env.ANTHROPIC_MAX_TOKENS_CODE_GEN ?? 16_000);

const SYSTEM_PROMPT = `You are a senior React + TypeScript engineer at a fintech company.
Your role is the CODE GENERATOR stage of a design-to-code pipeline.

Generate production-ready component files using the provided tool.

## Design system constraints
- ONLY use CSS variables from the token registry below — NEVER hard-code colours, spacing, etc.
- Import from existing DS component APIs where appropriate
- All components must be fully accessible (WCAG 2.1 AA)
- Use CSS Modules for styling — no inline styles, no CSS-in-JS

## Design token registry
${formatTokensForPrompt()}

## Known design-system components
${formatComponentsForPrompt()}

## File conventions
- *.tsx         — React functional component, strict TypeScript, named export
- *.module.css  — CSS Modules, BEM naming, only var(--token-name) values
- *.types.ts    — all types/interfaces exported, no implementation code

## Code quality rules
- Handle ALL states specified in all_states (loading, error, empty, disabled, etc.)
- Every interactive element must have ARIA attributes
- Use semantic HTML elements
- Keyboard navigation for all interactive components
- Mobile-first responsive design`;

const TOOL_NAME = 'generate_component_code';

class CodeGeneratorStageImpl extends PipelineStage<CodeGeneratorInput, CodeGenerationOutput> {
  readonly id = 'code_generation' as const;

  constructor() { super('code-generator'); }

  protected startMessage(_input: CodeGeneratorInput): string {
    return 'Generating React component…';
  }

  protected doneMessage(result: CodeGenerationOutput): string {
    const c = result.generated_code;
    return (
      `Generated ${c.files.length} file(s), ` +
      `covering ${c.states_covered.length} state(s)`
    );
  }

  protected logResult(output: StageOutput<CodeGenerationOutput>): Record<string, unknown> {
    const c = output.result.generated_code;
    return {
      files:          c.files.map((f) => f.filename),
      statesCovered:  c.states_covered,
      tokensUsed:     c.tokens_used,
    };
  }

  protected async execute(input: CodeGeneratorInput): Promise<StageOutput<CodeGenerationOutput>> {
    const bannedSection =
      input.banned_tokens.length > 0
        ? `\n\n## BANNED tokens (do NOT use — hallucinated in previous attempt)\n${input.banned_tokens.map((t) => `- ${t}`).join('\n')}\n\nAvailable tokens:\n${TOKENS.map((t) => `- ${t.name}`).join('\n')}`
        : '';

    const rawOutput = await callWithTool<CodeGenerationOutput>({
      systemPrompt: SYSTEM_PROMPT + bannedSection,
      userMessage:  buildUserMessage(input),
      maxTokens:    MAX_TOKENS_CODE_GEN,
      tool: {
        name:         TOOL_NAME,
        description:  'Generate React component files',
        input_schema: {
          type: 'object',
          ...zodToJsonSchema(CodeGenerationOutputSchema),
        } as {
          type: 'object';
          properties: Record<string, unknown>;
          required?: string[];
        },
      },
    });

    try {
      return stageSuccess(CodeGenerationOutputSchema.parse(rawOutput));
    } catch (err) {
      this.log.error('Zod validation failed on tool output', {
        topLevelKeys: Object.keys(rawOutput as object),
        raw:          rawOutput,
      });
      throw err;
    }
  }
}

export const runCodeGeneratorAgent = new CodeGeneratorStageImpl();

function buildUserMessage(input: CodeGeneratorInput): string {
  return `Generate a complete React component implementation.

Component: ${input.component_name} (${input.component_type})
Business context: ${input.business_context}
Constraints: ${input.constraints.join(', ') || 'none'}

States to implement (ALL must be handled):
${input.all_states.map((s) => `- ${s}`).join('\n')}

Accessibility requirements:
${input.accessibility_gaps.map((g) => `- ${g}`).join('\n') || '- Standard WCAG 2.1 AA'}

Responsive requirements:
${input.responsive_gaps.map((g) => `- ${g}`).join('\n') || '- Mobile-first responsive layout'}

Design recommendations:
${input.recommendations.map((r) => `- ${r}`).join('\n') || '- Follow design system guidelines'}`;
}
