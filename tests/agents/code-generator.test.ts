import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CallOptions } from '../../src/utils/llm';

vi.mock('../../src/utils/llm', () => ({
  callWithTool: vi.fn(),
}));

import { callWithTool } from '../../src/utils/llm';
import { runCodeGeneratorAgent } from '../../src/agents/code-generator.agent';
import type { CodeGeneratorInput } from '../../src/utils/schemas';

const mockCallWithTool = vi.mocked(callWithTool);
const noopProgress = vi.fn();

// ── Fixtures ──────────────────────────────────────────────────────────────────

const validLlmResponse = {
  generated_code: {
    framework:      'React',
    files: [
      { filename: 'PaymentCard.tsx',        content: 'export const PaymentCard = () => null;' },
      { filename: 'PaymentCard.module.css', content: '.card { color: var(--color-primary-500); }' },
      { filename: 'PaymentCard.types.ts',   content: 'export interface PaymentCardProps {}' },
    ],
    states_covered: ['default', 'loading', 'error'],
    tokens_used:    ['--color-primary-500'],
  },
};

const validInput: CodeGeneratorInput = {
  component_name:     'PaymentCard',
  component_type:     'card',
  business_context:   'Displays payment method in checkout',
  constraints:        ['masked card number'],
  all_states:         ['default', 'loading', 'error'],
  accessibility_gaps: ['aria-invalid on inputs'],
  responsive_gaps:    ['mobile stacking'],
  recommendations:    ['add skeleton'],
  banned_tokens:      [],
};

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => vi.clearAllMocks());

describe('runCodeGeneratorAgent — happy path', () => {
  it('returns status "success" on a valid LLM response', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runCodeGeneratorAgent.run(validInput, noopProgress);
    expect(output.status).toBe('success');
  });

  it('returns the generated files in result', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runCodeGeneratorAgent.run(validInput, noopProgress);
    expect(output.result.generated_code.files).toHaveLength(3);
    expect(output.result.generated_code.files[0].filename).toBe('PaymentCard.tsx');
  });

  it('returns states_covered in result', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runCodeGeneratorAgent.run(validInput, noopProgress);
    expect(output.result.generated_code.states_covered).toEqual(['default', 'loading', 'error']);
  });

  it('always returns empty warnings (code generator produces no soft issues)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const output = await runCodeGeneratorAgent.run(validInput, noopProgress);
    expect(output.warnings).toEqual([]);
  });

  it('calls onProgress twice (start + done)', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    const onProgress = vi.fn();
    await runCodeGeneratorAgent.run(validInput, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls[0][0].stage).toBe('code_generation');
    expect(onProgress.mock.calls[1][0].stage).toBe('code_generation');
  });
});

describe('runCodeGeneratorAgent — callWithTool invocation', () => {
  it('calls callWithTool with the correct tool name', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.tool.name).toBe('generate_component_code');
  });

  it('includes the component name in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('PaymentCard');
  });

  it('includes all states in the user message', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.userMessage).toContain('default');
    expect(opts.userMessage).toContain('loading');
    expect(opts.userMessage).toContain('error');
  });

  it('does NOT mention banned tokens in system prompt when list is empty', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run({ ...validInput, banned_tokens: [] }, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.systemPrompt).not.toContain('BANNED');
  });

  it('appends a BANNED tokens section to system prompt when banned_tokens is non-empty', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run({
      ...validInput,
      banned_tokens: ['--color-fake-token', '--spacing-999'],
    }, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.systemPrompt).toContain('BANNED');
    expect(opts.systemPrompt).toContain('--color-fake-token');
    expect(opts.systemPrompt).toContain('--spacing-999');
  });

  it('sets a higher maxTokens for code generation', async () => {
    mockCallWithTool.mockResolvedValueOnce(validLlmResponse);
    await runCodeGeneratorAgent.run(validInput, noopProgress);
    const opts = mockCallWithTool.mock.calls[0][0] as CallOptions;
    expect(opts.maxTokens).toBeGreaterThan(8192);
  });
});

describe('runCodeGeneratorAgent — error handling', () => {
  it('throws when the LLM response fails Zod validation', async () => {
    mockCallWithTool.mockResolvedValueOnce({ not_generated_code: true });
    await expect(runCodeGeneratorAgent.run(validInput, noopProgress)).rejects.toThrow();
  });

  it('throws when callWithTool returns an empty object (truncated response)', async () => {
    mockCallWithTool.mockResolvedValueOnce({});
    await expect(runCodeGeneratorAgent.run(validInput, noopProgress)).rejects.toThrow();
  });

  it('re-throws when callWithTool itself rejects', async () => {
    mockCallWithTool.mockRejectedValueOnce(new Error('Timeout'));
    await expect(runCodeGeneratorAgent.run(validInput, noopProgress)).rejects.toThrow('Timeout');
  });
});
