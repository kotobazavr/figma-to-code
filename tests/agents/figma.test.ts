import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/utils/figma', () => ({
  fetchFigmaEnrichment: vi.fn(),
}));

import { fetchFigmaEnrichment } from '../../src/utils/figma';
import { runFigmaAgent }        from '../../src/agents/figma.agent';
import type { FigmaInput }      from '../../src/utils/schemas';

const mockFetch = vi.mocked(fetchFigmaEnrichment);
const noopProgress = vi.fn();

const validEnrichment = {
  base64:        'abc123',
  mimeType:      'image/png' as const,
  layoutContext: '--- Figma Layout Tree: Card (FRAME) ---',
};

const minimalInput: FigmaInput = {
  figmaUrl: 'https://www.figma.com/design/FileKey/Component?node-id=1%3A2',
};

beforeEach(() => vi.clearAllMocks());

// ── Happy path ────────────────────────────────────────────────────────────────

describe('runFigmaAgent — happy path', () => {
  it('returns status "success" when enrichment is fetched', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    const output = await runFigmaAgent.run(minimalInput, noopProgress);
    expect(output.status).toBe('success');
  });

  it('returns base64 and mimeType in result', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    const output = await runFigmaAgent.run(minimalInput, noopProgress);
    expect(output.result.base64).toBe('abc123');
    expect(output.result.mimeType).toBe('image/png');
  });

  it('returns layoutContext in result', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    const output = await runFigmaAgent.run(minimalInput, noopProgress);
    expect(output.result.layoutContext).toContain('Figma Layout Tree');
  });

  it('returns empty warnings', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    const output = await runFigmaAgent.run(minimalInput, noopProgress);
    expect(output.warnings).toEqual([]);
  });

  it('calls onProgress twice (start + done)', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    const onProgress = vi.fn();
    await runFigmaAgent.run(minimalInput, onProgress);
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls[0][0].stage).toBe('figma');
    expect(onProgress.mock.calls[1][0].stage).toBe('figma');
  });

  it('passes the figmaUrl to fetchFigmaEnrichment', async () => {
    mockFetch.mockResolvedValueOnce(validEnrichment);
    await runFigmaAgent.run(minimalInput, noopProgress);
    expect(mockFetch).toHaveBeenCalledWith(minimalInput.figmaUrl);
  });
});

// ── Error handling ────────────────────────────────────────────────────────────

describe('runFigmaAgent — error handling', () => {
  it('throws when fetchFigmaEnrichment returns null', async () => {
    mockFetch.mockResolvedValueOnce(null);
    await expect(runFigmaAgent.run(minimalInput, noopProgress)).rejects.toThrow(
      /Could not fetch Figma design/,
    );
  });

  it('wraps the stage name in the error message when fetch throws', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network timeout'));
    await expect(runFigmaAgent.run(minimalInput, noopProgress)).rejects.toThrow(
      /stage "figma"/,
    );
  });

  it('throws when enrichment shape fails Zod validation', async () => {
    mockFetch.mockResolvedValueOnce({ base64: '', mimeType: 'image/bmp' } as never);
    await expect(runFigmaAgent.run(minimalInput, noopProgress)).rejects.toThrow();
  });
});
