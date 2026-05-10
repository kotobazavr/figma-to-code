/**
 * Stage 1 — Parser Agent
 *
 * Extracts structured metadata from a free-form component description:
 *   - Component type, name, business context
 *   - States explicitly mentioned
 *   - Relevant design tokens
 *   - Constraints and requirements
 */

import { callWithTool } from '../utils/llm';
import { ParserOutputSchema, zodToJsonSchema, type ParserInput, type ParserOutput } from '../utils/schemas';
import { stageSuccess, type StageOutput } from '../utils/stage';
import { PipelineStage, type ProgressCallback } from '../pipeline/pipeline-stage';
import { formatTokensForPrompt } from '../design-system/tokens';
import { formatComponentsForPrompt } from '../design-system/components';

const SYSTEM_PROMPT = `You are a senior frontend architect specialising in fintech design systems.
Your role is the PARSER stage of a design-to-code pipeline.

Given a UI component description and an optional Figma screenshot, extract structured metadata
using the provided tool. Be thorough but do not invent information not present in the inputs.

## Design token registry (CSS variables you may reference)
${formatTokensForPrompt()}

## Known design-system components
${formatComponentsForPrompt()}

## Guidelines
- Component name: PascalCase, descriptive (e.g. PaymentCard, TransactionTable)
- Component type: choose the closest from [form, card, table, modal, page, wizard, other]
- specified_states: ONLY states explicitly visible in the image or mentioned in the description
- tokens_referenced: CSS variable names from the registry that clearly apply; when an image is
  provided, map visible colours to the nearest token (e.g. a blue CTA → --color-primary-500)
  rather than referencing raw hex values
- constraints: concrete rules from the description or clearly implied by the visual design
  (e.g. "masked card number", "icon always left-aligned")
- business_context: explain the fintech domain role of this component in 1–2 sentences

## When a Figma screenshot is attached
- Treat the image as the authoritative source of truth for visual design
- Identify all visible UI sub-elements (icons, labels, badges, inputs) and note them in constraints
- Infer component states from visible variants shown side-by-side in the frame (e.g. default,
  hover, disabled, error)
- Use actual rendered colours and typography to select the correct design tokens

## When a Figma Layout Tree block is present in the description
The block starts with "--- Figma Layout Tree:" and contains the exact design specification
extracted from the Figma node JSON.  Use it as follows:
- Token names (e.g. --color-primary-500, --spacing-4) are already resolved — copy them
  directly into tokens_referenced; do not remap or approximate
- Layout rows/columns map to the component's flex structure; use them to identify child
  elements and extract constraints (e.g. "row layout, gap: --spacing-2")
- TEXT nodes with font metadata tell you which font-size and font-weight tokens apply
- Child node names (in quotes) reveal the component's internal sub-elements`;

const TOOL_NAME = 'extract_component_metadata';

class ParserStageImpl extends PipelineStage<ParserInput, ParserOutput> {
  readonly id = 'parser' as const;

  constructor() { super('parser'); }

  protected startMessage(_input: ParserInput): string {
    return 'Parsing component description…';
  }

  protected doneMessage(result: ParserOutput): string {
    return `Parsed: ${result.component.name} (${result.component.type})`;
  }

  protected logResult(output: StageOutput<ParserOutput>): Record<string, unknown> {
    const r = output.result;
    return {
      name:   r.component.name,
      type:   r.component.type,
      states: r.extraction.specified_states,
      tokens: r.extraction.tokens_referenced,
    };
  }

  protected async execute(input: ParserInput): Promise<StageOutput<ParserOutput>> {
    const rawOutput = await callWithTool<ParserOutput>({
      systemPrompt:  SYSTEM_PROMPT,
      userMessage:   buildUserMessage(input.description),
      imageBase64:   input.imageBase64,
      imageMimeType: input.imageMimeType,
      tool: {
        name:        TOOL_NAME,
        description: 'Extract structured metadata from the component description',
        input_schema: {
          type: 'object',
          ...zodToJsonSchema(ParserOutputSchema),
        } as {
          type: 'object';
          properties: Record<string, unknown>;
          required?: string[];
        },
      },
    });

    try {
      return stageSuccess(ParserOutputSchema.parse(rawOutput));
    } catch (err) {
      this.log.error('Zod validation failed on tool output', {
        topLevelKeys: Object.keys(rawOutput as object),
        raw: rawOutput,
      });
      throw err;
    }
  }
}

export const runParserAgent = new ParserStageImpl();

// Re-export the run method bound to the instance for backward-compatible typing
export type { ProgressCallback };

function buildUserMessage(description: string): string {
  return `Please analyse the following UI component description and extract structured metadata using the tool.\n\n${description}`;
}
