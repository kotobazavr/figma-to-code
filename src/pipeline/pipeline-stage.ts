/**
 * PipelineStage — abstract base class for every pipeline step.
 *
 * Subclasses implement the domain logic in `execute()` and declare
 * the three message/log methods.  The base `run()` method handles:
 *   - progress callbacks (before and after)
 *   - structured logging (start, complete, error)
 *   - error wrapping with stage context
 *
 * A stage does NOT have to be LLM-backed.  A declarative linter or
 * formatter satisfies the same contract by implementing `execute()`.
 */

import type { Logger } from '../utils/logger';
import { logger }      from '../utils/logger';
import type { StageOutput } from '../utils/stage';

export type StageId =
  | 'figma'
  | 'parser'
  | 'gap_analysis'
  | 'code_generation'
  | 'validation'
  | 'done';

export interface ProgressEvent {
  stage:   StageId;
  message: string;
}

export type ProgressCallback = (event: ProgressEvent) => void;

export abstract class PipelineStage<I, O> {
  /** Identifies this stage in progress events and log output. */
  abstract readonly id: StageId;

  /** The actual work — LLM call, static analysis, transformation, etc. */
  protected abstract execute(input: I): Promise<StageOutput<O>>;

  /** Progress message emitted before execution starts. */
  protected abstract startMessage(input: I): string;

  /** Progress message emitted after execution completes successfully. */
  protected abstract doneMessage(result: O): string;

  /**
   * Optional structured fields for the completion log entry.
   * Receives the full StageOutput so warnings are accessible.
   * Default returns an empty object (no extra log fields).
   */
  protected logResult(_output: StageOutput<O>): Record<string, unknown> {
    return {};
  }

  protected readonly log: Logger;

  constructor(loggerName: string) {
    this.log = logger(loggerName);
  }

  async run(input: I, onProgress: ProgressCallback): Promise<StageOutput<O>> {
    onProgress({ stage: this.id, message: this.startMessage(input) });
    this.log.info(`Stage "${this.id}" starting`);

    try {
      const output = await this.execute(input);
      onProgress({ stage: this.id, message: this.doneMessage(output.result) });
      this.log.info(`Stage "${this.id}" complete`, this.logResult(output));
      return output;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.error(`Stage "${this.id}" failed: ${message}`, err);
      throw new Error(`Pipeline failed at stage "${this.id}": ${message}`, { cause: err });
    }
  }
}
