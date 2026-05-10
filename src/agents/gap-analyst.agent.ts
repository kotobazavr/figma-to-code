/**
 * Stage 2 — Gap Analyst Agent
 *
 * Analyses the parsed component metadata and identifies:
 *   - Missing interaction / lifecycle states
 *   - Accessibility gaps (WCAG 2.1 AA)
 *   - Responsive-layout gaps
 *   - Actionable design recommendations
 */

import { callWithTool } from '../utils/llm';
import { GapAnalysisOutputSchema, zodToJsonSchema, type GapAnalystInput, type GapAnalysisOutput } from '../utils/schemas';
import { stageSuccess, type StageOutput } from '../utils/stage';
import { PipelineStage } from '../pipeline/pipeline-stage';
import { formatTokensForPrompt } from '../design-system/tokens';
import { formatComponentsForPrompt } from '../design-system/components';

const SYSTEM_PROMPT = `You are a senior UX engineer and accessibility specialist.
Your role is the GAP ANALYST stage of a design-to-code pipeline.

You receive parsed metadata about a UI component and must identify all gaps that must
be addressed before implementation — using the provided tool.

## Design token registry (CSS variables you may reference)
${formatTokensForPrompt()}

## Known design-system components
${formatComponentsForPrompt()}

## Gap analysis rules
- missing_states: states a robust production component should have but were not specified
  (e.g. loading, empty, error, disabled, skeleton)
- accessibility_gaps: specific WCAG 2.1 AA requirements not mentioned
  (e.g. ARIA labels, keyboard navigation, focus management, colour contrast)
- responsive_gaps: breakpoints or layout adaptations not covered
  (e.g. mobile stacking, touch targets, font scaling)
- recommendations: concrete, actionable design/UX improvements (max 5)
- Do NOT repeat information already present in specified_states or constraints`;

const TOOL_NAME = 'identify_component_gaps';

class GapAnalystStageImpl extends PipelineStage<GapAnalystInput, GapAnalysisOutput> {
  readonly id = 'gap_analysis' as const;

  constructor() { super('gap-analyst'); }

  protected startMessage(_input: GapAnalystInput): string {
    return 'Analysing component gaps…';
  }

  protected doneMessage(result: GapAnalysisOutput): string {
    const g = result.gap_analysis;
    return (
      `Found ${g.missing_states.length} missing states, ` +
      `${g.accessibility_gaps.length} a11y gaps, ` +
      `${g.responsive_gaps.length} responsive gaps`
    );
  }

  protected logResult(output: StageOutput<GapAnalysisOutput>): Record<string, unknown> {
    const g = output.result.gap_analysis;
    return {
      missingStates:      g.missing_states,
      accessibilityGaps:  g.accessibility_gaps,
      responsiveGaps:     g.responsive_gaps,
      recommendations:    g.recommendations,
    };
  }

  protected async execute(input: GapAnalystInput): Promise<StageOutput<GapAnalysisOutput>> {
    const rawOutput = await callWithTool<GapAnalysisOutput>({
      systemPrompt: SYSTEM_PROMPT,
      userMessage:  buildUserMessage(input),
      tool: {
        name:         TOOL_NAME,
        description:  'Identify missing states, accessibility gaps, and responsive gaps',
        input_schema: {
          type: 'object',
          ...zodToJsonSchema(GapAnalysisOutputSchema),
        } as {
          type: 'object';
          properties: Record<string, unknown>;
          required?: string[];
        },
      },
    });

    try {
      return stageSuccess(GapAnalysisOutputSchema.parse(rawOutput));
    } catch (err) {
      this.log.error('Zod validation failed on tool output', { raw: rawOutput });
      throw err;
    }
  }
}

export const runGapAnalystAgent = new GapAnalystStageImpl();

function buildUserMessage(input: GapAnalystInput): string {
  return `Analyse the following component specification for gaps and missing requirements.

Component: ${input.component_name} (${input.component_type})
Business context: ${input.business_context}
Specified states: ${input.specified_states.join(', ') || 'none'}
Constraints: ${input.constraints.join(', ') || 'none'}

Identify all missing states, accessibility gaps, and responsive design gaps.`;
}
