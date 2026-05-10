/**
 * Stage 0 — Figma Agent
 *
 * Fetches the Figma node as a rendered PNG image and extracts a recursive,
 * token-mapped layout tree from the Figma node JSON.
 *
 * This stage is NOT LLM-backed — execute() calls the Figma REST API directly.
 * It satisfies the PipelineStage contract so the orchestrator gets automatic
 * progress callbacks, structured logging, and error wrapping for free.
 *
 * Output is consumed by toParserInput() to produce the Parser (Stage 1) input.
 */

import { fetchFigmaEnrichment }          from '../utils/figma';
import { FigmaOutputSchema, type FigmaInput, type FigmaOutput } from '../utils/schemas';
import { stageSuccess, type StageOutput } from '../utils/stage';
import { PipelineStage, type ProgressCallback } from '../pipeline/pipeline-stage';

class FigmaStageImpl extends PipelineStage<FigmaInput, FigmaOutput> {
  readonly id = 'figma' as const;

  constructor() { super('figma'); }

  protected startMessage(_input: FigmaInput): string {
    return 'Fetching Figma node image and layout tree…';
  }

  protected doneMessage(result: FigmaOutput): string {
    const layout = result.layoutContext ? 'layout ✓' : 'layout ✗ (no node-tree)';
    return `Fetched: image ✓, ${layout}`;
  }

  protected logResult(output: StageOutput<FigmaOutput>): Record<string, unknown> {
    return {
      imageSizeBytes:   Math.round(output.result.base64.length * 0.75),
      hasLayoutContext: output.result.layoutContext.length > 0,
    };
  }

  protected async execute(input: FigmaInput): Promise<StageOutput<FigmaOutput>> {
    const enrichment = await fetchFigmaEnrichment(input.figmaUrl);

    if (!enrichment) {
      throw new Error(
        `Could not fetch Figma design from "${input.figmaUrl}". ` +
        'Ensure the URL contains a node-id and FIGMA_ACCESS_TOKEN is set.',
      );
    }

    return stageSuccess(FigmaOutputSchema.parse(enrichment));
  }
}

export const runFigmaAgent = new FigmaStageImpl();

export type { ProgressCallback };
