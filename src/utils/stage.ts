/**
 * Pipeline stage contract.
 *
 * A Stage is any pipeline step — LLM-backed, declarative, or hybrid.
 * The callable type Stage<I, O> expresses the contract without implying
 * a particular implementation strategy.
 *
 *   StageOutput<V>   — uniform result envelope for every stage
 *   Stage<I, O>      — callable type: (input: I) => Promise<StageOutput<O>>
 */

export type StageStatus = 'success' | 'warning' | 'error';

export interface StageOutput<V> {
  status:   StageStatus;
  result:   V;
  /** Non-fatal issues. The orchestrator may act on these (e.g. trigger re-gen). */
  warnings: string[];
  /** Fatal issues present when status === 'error'. */
  errors:   string[];
}

/** Callable contract satisfied by every pipeline stage, agentic or not. */
export type Stage<I, O> = (input: I) => Promise<StageOutput<O>>;

export function stageSuccess<V>(result: V, warnings: string[] = []): StageOutput<V> {
  return {
    status:   warnings.length > 0 ? 'warning' : 'success',
    result,
    warnings,
    errors: [],
  };
}

export function stageFailure(errors: string[]): StageOutput<never> {
  return {
    status:   'error',
    result:   undefined as never,
    warnings: [],
    errors,
  };
}
