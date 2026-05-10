/**
 * Pipeline Orchestrator
 *
 * Wires the four stages in sequence and handles the re-generation loop:
 *
 *   Parser → GapAnalyst → CodeGenerator → Validator
 *                               ↑               │
 *                               └── re-gen ─────┘ (if hallucinations found, max 2 re-gens)
 *
 * Each stage is a PipelineStage subclass that handles its own progress callbacks,
 * structured logging, and error wrapping via PipelineStage.run().
 *
 * Cross-stage data assembly lives exclusively in src/pipeline/mappers.ts —
 * the orchestrator only calls stages with their dedicated input types.
 */

import 'dotenv/config';
import { runFigmaAgent }         from '../agents/figma.agent';
import { runParserAgent }        from '../agents/parser.agent';
import { runGapAnalystAgent }    from '../agents/gap-analyst.agent';
import { runCodeGeneratorAgent } from '../agents/code-generator.agent';
import { runValidatorAgent }     from '../agents/validator.agent';
import {
  toParserInput,
  toGapAnalystInput,
  toCodeGeneratorInput,
  toValidatorInput,
}                                from './mappers';
import { logger }                from '../utils/logger';
import type { PipelineOutput }   from '../utils/schemas';

// Re-export so callers (CLI, API) continue to import from one place.
export type { StageId, ProgressEvent, ProgressCallback } from './pipeline-stage';

const log = logger('orchestrator');

export interface PipelineInput {
  description: string;
  figmaUrl:    string;
}

const MAX_REGEN_ATTEMPTS = 2;

export async function runPipeline(
  input:      PipelineInput,
  onProgress: import('./pipeline-stage').ProgressCallback = () => undefined,
): Promise<PipelineOutput> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill in your key.');
  }

  // ── Stage 0: Figma ────────────────────────────────────────────────────────
  const figmaOutput  = (await runFigmaAgent.run({ figmaUrl: input.figmaUrl }, onProgress)).result;

  // ── Stage 1: Parser ───────────────────────────────────────────────────────
  const parserInput  = toParserInput(input.description, figmaOutput);
  const parserOutput = (await runParserAgent.run(parserInput, onProgress)).result;

  // ── Stage 2: Gap Analyst ─────────────────────────────────────────────────
  const gapInput  = toGapAnalystInput(parserOutput);
  const gapOutput = (await runGapAnalystAgent.run(gapInput, onProgress)).result;

  // ── Stage 3 + 4: Code generation with re-gen loop ────────────────────────
  let bannedTokens: string[] = [];

  let codeInput  = toCodeGeneratorInput(parserOutput, gapOutput, bannedTokens);
  let codeOutput = (await runCodeGeneratorAgent.run(codeInput, onProgress)).result;

  let validatorInput   = toValidatorInput(parserOutput, gapOutput, codeOutput);
  let validationResult = await runValidatorAgent.run(validatorInput, onProgress);

  for (let attempt = 1; attempt <= MAX_REGEN_ATTEMPTS; attempt++) {
    if (!validationResult.warnings.length) break;

    bannedTokens = [...new Set([...bannedTokens, ...validationResult.warnings])];

    log.warn(
      `Re-generation triggered (attempt ${attempt}/${MAX_REGEN_ATTEMPTS})`,
      { bannedTokens },
    );
    onProgress({
      stage:   'code_generation',
      message: `Re-generating (attempt ${attempt}/${MAX_REGEN_ATTEMPTS}) — avoiding ${bannedTokens.join(', ')}`,
    });

    codeInput  = toCodeGeneratorInput(parserOutput, gapOutput, bannedTokens);
    codeOutput = (await runCodeGeneratorAgent.run(codeInput, onProgress)).result;

    validatorInput   = toValidatorInput(parserOutput, gapOutput, codeOutput);
    validationResult = await runValidatorAgent.run(validatorInput, onProgress);
  }

  const validationOutput = validationResult.result;

  onProgress({ stage: 'done', message: 'Pipeline complete.' });
  log.info('Pipeline complete', {
    component:       parserOutput.component.name,
    tokenCompliance: validationOutput.validation.token_compliance,
    statesCoverage:  validationOutput.validation.states_coverage,
    a11yScore:       validationOutput.validation.accessibility_score,
    hallucinations:  validationOutput.validation.hallucinations_caught.length,
    files:           codeOutput.generated_code.files.map((f) => f.filename),
  });

  return {
    ...parserOutput,
    ...gapOutput,
    ...codeOutput,
    ...validationOutput,
  };
}
