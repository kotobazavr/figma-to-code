import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CallOptions } from '../../src/utils/llm';

vi.mock('../../src/utils/llm', () => ({
  callWithTool: vi.fn(),
}));

import { callWithTool } from '../../src/utils/llm';
import { runParserAgent } from '../../src/agents/parser.agent';
import type { ParserInput } from '../../src/utils/schemas';

const mockCallWithTool = vi.mocked(callWithTool);
const noopProgress = vi.fn();

// ── Fixtures ──────────────────────────────────────────────────────────────────

const validLlmResponse = {
  component: {
    name:             'PaymentCard',
    type:             'card',
    business_context: 'Displays payment method details in a checkout flow',
  },
  extraction: {
    specified_states:  ['default', 'loading'],
    tokens_referenced: ['--color-primary-500'],
    constraints:       ['masked card number'],
  },
};

const minimalInput: ParserInput = {
  description: 'A payment card component showing card number, expiry and CVV',
};

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => vi.clearAllMocks());

describe('runParserAgent — happy path', () => {
  it('returns status "success" on a valid LLM response', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runParserAgent.run(minimalInput, noopProgress);
    expect(output.status).toBe('success');
  });

  it('returns the parsed component metadata in result', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runParserAgent.run(minimalInput, noopProgress);
    expect(output.result.component.name).toBe('PaymentCard');
    expect(output.result.component.type).toBe('card');
    expect(output.result.extraction.specified_states).toEqual(['default', 'loading']);
  });

  it('always returns empty warnings (parser produces no soft issues)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runParserAgent.run(minimalInput, noopProgress);
    expect(output.warnings).toEqual([]);
  });

  it('calls onProgress twice (start + done)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const onProgress = vi.fn();
    await runParserAgent.run(minimalInput, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls[0][0].stage).toBe('parser');
    expect(onProgress.mock.calls[1][0].stage).toBe('parser');
  });
});

describe('runParserAgent — callWithTool invocation', () => {
  it('calls callWithTool with the correct tool name', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runParserAgent.run(minimalInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.tool.name).toBe('extract_component_metadata');
  });

  it('forwards imageBase64 and imageMimeType when provided', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runParserAgent.run({
      description:   'A card component',
      imageBase64:   'abc123',
      imageMimeType: 'image/png',
    }, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.imageBase64).toBe('abc123');
    expect(opts.imageMimeType).toBe('image/png');
  });

  it('passes undefined for image fields when not provided', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runParserAgent.run(minimalInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.imageBase64).toBeUndefined();
    expect(opts.imageMimeType).toBeUndefined();
  });

  it('includes the description in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runParserAgent.run({ description: 'Unique payment widget description' }, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('Unique payment widget description');
  });
});

describe('runParserAgent — error handling', () => {
  it('throws when the LLM response fails Zod validation', async () => {
    mockCallWithTool.mockResolvedValueOnce({ unexpected: 'shape' });
    await expect(runParserAgent.run(minimalInput, noopProgress)).rejects.toThrow();
  });

  it('re-throws when callWithTool itself rejects', async () => {
    mockCallWithTool.mockRejectedValueOnce(new Error('Network error'));
    await expect(runParserAgent.run(minimalInput, noopProgress)).rejects.toThrow('Network error');
  });
});
