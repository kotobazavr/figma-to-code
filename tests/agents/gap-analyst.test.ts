import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CallOptions } from '../../src/utils/llm';

vi.mock('../../src/utils/llm', () => ({
  callWithTool: vi.fn(),
}));

import { callWithTool } from '../../src/utils/llm';
import { runGapAnalystAgent } from '../../src/agents/gap-analyst.agent';
import type { GapAnalystInput } from '../../src/utils/schemas';

const mockCallWithTool = vi.mocked(callWithTool);
const noopProgress = vi.fn();

// ── Fixtures ──────────────────────────────────────────────────────────────────

const validLlmResponse = {
  gap_analysis: {
    missing_states:     ['disabled', 'empty'],
    accessibility_gaps: ['missing aria-live for error messages'],
    responsive_gaps:    ['no mobile stacking layout specified'],
    recommendations:    ['add skeleton loading state'],
  },
};

const validInput: GapAnalystInput = {
  component_name:   'TransactionTable',
  component_type:   'table',
  business_context: 'Displays a paginated list of financial transactions',
  specified_states: ['default', 'loading'],
  constraints:      ['max 50 rows per page'],
};

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => vi.clearAllMocks());

describe('runGapAnalystAgent — happy path', () => {
  it('returns status "success" on a valid LLM response', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runGapAnalystAgent.run(validInput, noopProgress);
    expect(output.status).toBe('success');
  });

  it('returns the gap analysis in result', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runGapAnalystAgent.run(validInput, noopProgress);
    expect(output.result.gap_analysis.missing_states).toEqual(['disabled', 'empty']);
    expect(output.result.gap_analysis.accessibility_gaps).toEqual([
      'missing aria-live for error messages',
    ]);
  });

  it('always returns empty warnings (gap analyst produces no soft issues)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runGapAnalystAgent.run(validInput, noopProgress);
    expect(output.warnings).toEqual([]);
  });

  it('calls onProgress twice (start + done)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const onProgress = vi.fn();
    await runGapAnalystAgent.run(validInput, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls[0][0].stage).toBe('gap_analysis');
    expect(onProgress.mock.calls[1][0].stage).toBe('gap_analysis');
  });
});

describe('runGapAnalystAgent — callWithTool invocation', () => {
  it('calls callWithTool with the correct tool name', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runGapAnalystAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.tool.name).toBe('identify_component_gaps');
  });

  it('includes the component name in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runGapAnalystAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('TransactionTable');
  });

  it('includes specified states in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runGapAnalystAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('default');
    expect(opts.userMessage).toContain('loading');
  });

  it('includes constraints in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runGapAnalystAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('max 50 rows per page');
  });
});

describe('runGapAnalystAgent — error handling', () => {
  it('throws when the LLM response fails Zod validation', async () => {
    mockCallWithTool.mockResolvedValueOnce({ not_gap_analysis: true });
    await expect(runGapAnalystAgent.run(validInput, noopProgress)).rejects.toThrow();
  });

  it('re-throws when callWithTool itself rejects', async () => {
    mockCallWithTool.mockRejectedValueOnce(new Error('Rate limit'));
    await expect(runGapAnalystAgent.run(validInput, noopProgress)).rejects.toThrow('Rate limit');
  });
});
