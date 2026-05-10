import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ValidatorInput } from '../../src/utils/schemas';

// Mock the LLM layer so no real API calls are made.
// The mock is hoisted before imports, so the validator module
// picks up the mocked version of callWithTool.
vi.mock('../../src/utils/llm', () => ({
  callWithTool: vi.fn(),
}));

import { callWithTool } from '../../src/utils/llm';
import { runValidatorAgent } from '../../src/agents/validator.agent';

const mockCallWithTool = vi.mocked(callWithTool);
const noopProgress = vi.fn();

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns a minimal LLM response that satisfies ValidationOutputSchema. */
function makeLlmResponse(overrides: Partial<{
  token_compliance:      boolean;
  states_coverage:       string;
  accessibility_score:   string;
  issues_found:          string[];
  hallucinations_caught: string[];
}> = {}) {
  return {
    validation: {
      token_compliance:      true,
      states_coverage:       '3/3',
      accessibility_score:   'AA-compliant',
      issues_found:          [],
      hallucinations_caught: [],
      ...overrides,
    },
  };
}

/** Builds a ValidatorInput with configurable CSS code and states. */
function makeInput(options: {
  cssCode?:        string;
  tsxCode?:        string;
  expectedStates?: string[];
} = {}): ValidatorInput {
  return {
    generated_files: [
      {
        filename: 'Card.tsx',
        content:  options.tsxCode ?? '<div className={styles.card}>Card</div>',
      },
      {
        filename: 'Card.module.css',
        content:  options.cssCode ?? '.card { color: var(--color-primary-500); }',
      },
    ],
    all_expected_states: options.expectedStates ?? ['default', 'loading', 'error'],
    accessibility_gaps:  ['aria-invalid on inputs'],
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

describe('runValidatorAgent — token compliance', () => {
  it('returns status "success" and empty warnings when all tokens are valid', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      cssCode: '.card { color: var(--color-primary-500); background: var(--color-neutral-0); }',
    }), noopProgress);

    expect(output.status).toBe('success');
    expect(output.warnings).toEqual([]);
    expect(output.result.validation.token_compliance).toBe(true);
  });

  it('returns status "warning" and populates warnings with hallucinated token names', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      cssCode: '.card { color: var(--color-fake-brand); background: var(--spacing-999); }',
    }), noopProgress);

    expect(output.status).toBe('warning');
    expect(output.warnings).toContain('--color-fake-brand');
    expect(output.warnings).toContain('--spacing-999');
  });

  it('sets token_compliance to false in the result when hallucinations are found', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      cssCode: '.card { color: var(--color-does-not-exist); }',
    }), noopProgress);

    expect(output.result.validation.token_compliance).toBe(false);
  });

  it('includes hallucinated token names in hallucinations_caught in the result', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      cssCode: '.card { color: var(--color-made-up); }',
    }), noopProgress);

    const messages = output.result.validation.hallucinations_caught;
    expect(messages.some((m) => m.includes('--color-made-up'))).toBe(true);
  });

  it('does not emit warnings when tokens are a mix of valid and no invalid ones', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      cssCode: `
        .card { color: var(--color-primary-500); }
        .error { color: var(--color-danger); }
        .spacing { padding: var(--spacing-4); }
      `,
    }), noopProgress);

    expect(output.warnings).toEqual([]);
  });

  it('calls onProgress twice (start + done)', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());
    const onProgress = vi.fn();
    await runValidatorAgent.run(makeInput(), onProgress);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls[0][0].stage).toBe('validation');
    expect(onProgress.mock.calls[1][0].stage).toBe('validation');
  });
});

describe('runValidatorAgent — state coverage', () => {
  it('reflects full coverage when all expected state keywords appear in the code', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      tsxCode: `
        {state === 'loading' && <Spinner />}
        {state === 'error' && <ErrorBanner />}
        {state === 'default' && <Card />}
      `,
      expectedStates: ['loading', 'error', 'default'],
    }), noopProgress);

    expect(output.result.validation.states_coverage).toBe('3/3');
  });

  it('reflects partial coverage when some states are missing from the code', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      tsxCode: '{state === "loading" && <Spinner />}',
      expectedStates: ['loading', 'error', 'disabled'],
    }), noopProgress);

    expect(output.result.validation.states_coverage).toBe('1/3');
  });

  it('reports 0/N when no expected states appear in the code', async () => {
    mockCallWithTool.mockResolvedValueOnce(makeLlmResponse());

    const output = await runValidatorAgent.run(makeInput({
      tsxCode:        '<div>Static content only</div>',
      expectedStates: ['loading', 'error'],
    }), noopProgress);

    expect(output.result.validation.states_coverage).toBe('0/2');
  });
});

describe('runValidatorAgent — LLM result passthrough', () => {
  it('preserves the LLM accessibility_score in the result', async () => {
    mockCallWithTool.mockResolvedValueOnce(
      makeLlmResponse({ accessibility_score: 'AA-partial' }),
    );

    const output = await runValidatorAgent.run(makeInput(), noopProgress);
    expect(output.result.validation.accessibility_score).toBe('AA-partial');
  });

  it('preserves the LLM issues_found in the result', async () => {
    mockCallWithTool.mockResolvedValueOnce(
      makeLlmResponse({ issues_found: ['Missing role on interactive element'] }),
    );

    const output = await runValidatorAgent.run(makeInput(), noopProgress);
    expect(output.result.validation.issues_found).toContain(
      'Missing role on interactive element',
    );
  });

  it('throws when callWithTool returns data that fails Zod validation', async () => {
    mockCallWithTool.mockResolvedValueOnce({ validation: { broken: true } });
    await expect(runValidatorAgent.run(makeInput(), noopProgress)).rejects.toThrow();
  });
});
