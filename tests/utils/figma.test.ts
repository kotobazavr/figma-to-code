import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseFigmaUrl, fetchFigmaImage, fetchFigmaEnrichment } from '../../src/utils/figma';
import type { FigmaOutput } from '../../src/utils/schemas';

// ── parseFigmaUrl ─────────────────────────────────────────────────────────────

describe('parseFigmaUrl', () => {
  it('parses a /file/ URL with a node-id', () => {
    const result = parseFigmaUrl(
      'https://www.figma.com/file/AbCdEf123/MyDesign?node-id=12%3A34',
    );
    expect(result).toEqual({ fileKey: 'AbCdEf123', nodeId: '12:34' });
  });

  it('parses a /design/ URL with a node-id', () => {
    const result = parseFigmaUrl(
      'https://www.figma.com/design/XyZ789/MyDesign?node-id=5-10',
    );
    expect(result).toEqual({ fileKey: 'XyZ789', nodeId: '5-10' });
  });

  it('returns an empty nodeId when node-id query param is absent', () => {
    const result = parseFigmaUrl('https://www.figma.com/file/AbCdEf123/MyDesign');
    expect(result).toEqual({ fileKey: 'AbCdEf123', nodeId: '' });
  });

  it('returns null for a non-Figma URL', () => {
    expect(parseFigmaUrl('https://example.com/design/foo')).toBeNull();
  });

  it('returns null when the path has no /file/ or /design/ segment', () => {
    expect(parseFigmaUrl('https://www.figma.com/community/plugin/123')).toBeNull();
  });

  it('returns null for a plain string that is not a URL', () => {
    expect(parseFigmaUrl('not a url')).toBeNull();
  });
});

// ── fetchFigmaImage ───────────────────────────────────────────────────────────

const FIGMA_URL = 'https://www.figma.com/design/FileKey123/Component?node-id=1%3A2';
const CDN_URL   = 'https://cdn.figma.com/rendered/node.png';
const PNG_BYTES = Buffer.from('fake-png-bytes');

describe('fetchFigmaImage', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, FIGMA_ACCESS_TOKEN: 'test-token' };
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  it('returns null and warns when FIGMA_ACCESS_TOKEN is not set', async () => {
    delete process.env.FIGMA_ACCESS_TOKEN;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('FIGMA_ACCESS_TOKEN'));
  });

  it('returns null and warns when no node-id is in the URL', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage('https://www.figma.com/design/FileKey123/Component');

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('node-id'));
  });

  it('returns null when the Figma export API returns a non-OK status', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('Forbidden', { status: 403 }),
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('403'));
  });

  it('returns null when the export API returns an err field', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ images: {}, err: 'Node not found' }), { status: 200 }),
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Node not found'));
  });

  it('returns null when the export API returns no image URL for the node', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ images: { '1:2': null }, err: null }), { status: 200 }),
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('no image URL'));
  });

  it('returns null when the CDN image download fails', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('404'));
  });

  it('returns base64-encoded PNG on a successful fetch', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(PNG_BYTES));

    const result = await fetchFigmaImage(FIGMA_URL);

    expect(result).not.toBeNull();
    expect(result?.mimeType).toBe('image/png');
    expect(result?.base64).toBe(PNG_BYTES.toString('base64'));
  });

  it('sends X-Figma-Token header on the export API call', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(PNG_BYTES));

    await fetchFigmaImage(FIGMA_URL);

    const [exportUrl, exportInit] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(exportUrl).toContain('FileKey123');
    expect((exportInit.headers as Record<string, string>)['X-Figma-Token']).toBe('test-token');
  });

  it('requests PNG format at 2× scale', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(PNG_BYTES));

    await fetchFigmaImage(FIGMA_URL);

    const [exportUrl] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(exportUrl).toContain('format=png');
    expect(exportUrl).toContain('scale=2');
  });

  it('returns null for an invalid Figma URL', async () => {
    const result = await fetchFigmaImage('https://example.com/not-figma');
    expect(result).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

// ── fetchFigmaEnrichment ──────────────────────────────────────────────────────

const MOCK_NODE = {
  id:   '1:2',
  name: 'PaymentCard',
  type: 'FRAME',
  layoutMode: 'VERTICAL',
  paddingTop: 16, paddingRight: 16, paddingBottom: 16, paddingLeft: 16,
  itemSpacing: 12,
  primaryAxisAlignItems: 'MIN',
  counterAxisAlignItems: 'MIN',
  cornerRadius: 8,
  fills: [{ type: 'SOLID', color: { r: 0.31, g: 0.275, b: 0.898 } }],
  children: [
    {
      id:   '1:3',
      name: 'CardNumber',
      type: 'TEXT',
      style: { fontFamily: 'Inter', fontSize: 14, fontWeight: 600 },
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
    },
  ],
};

function makeFetchMock() {
  return vi.mocked(fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('api.figma.com/v1/images/')) {
      return new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }));
    }
    if (url.includes('api.figma.com/v1/files/')) {
      return new Response(JSON.stringify({ nodes: { '1:2': { document: MOCK_NODE } } }));
    }
    if (url === CDN_URL) {
      return new Response(PNG_BYTES);
    }
    return new Response('Not Found', { status: 404 });
  });
}

describe('fetchFigmaEnrichment', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, FIGMA_ACCESS_TOKEN: 'test-token' };
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  it('returns null when FIGMA_ACCESS_TOKEN is missing', async () => {
    delete process.env.FIGMA_ACCESS_TOKEN;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await fetchFigmaEnrichment(FIGMA_URL)).toBeNull();
  });

  it('returns null for an invalid Figma URL', async () => {
    expect(await fetchFigmaEnrichment('https://example.com/foo')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns null when no node-id is present in the URL', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const result = await fetchFigmaEnrichment('https://www.figma.com/design/FileKey123/Component');
    expect(result).toBeNull();
  });

  it('returns base64 image and layoutContext on success', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);

    expect(result).not.toBeNull();
    expect(result?.mimeType).toBe('image/png');
    expect(result?.base64).toBe(PNG_BYTES.toString('base64'));
    expect(result?.layoutContext).toContain('Figma Layout Tree');
  });

  it('layout context contains the root node name and type', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);
    expect(result?.layoutContext).toContain('PaymentCard');
    expect(result?.layoutContext).toContain('FRAME');
  });

  it('layout context maps padding/gap to spacing tokens', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);
    // 16px → --spacing-4, 12px → --spacing-3
    expect(result?.layoutContext).toContain('--spacing-4');
    expect(result?.layoutContext).toContain('--spacing-3');
  });

  it('layout context maps corner radius to a radius token', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);
    expect(result?.layoutContext).toContain('--radius-md');
  });

  it('layout context includes child node names', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);
    expect(result?.layoutContext).toContain('CardNumber');
  });

  it('layout context maps font-size and font-weight to tokens', async () => {
    makeFetchMock();
    const result = await fetchFigmaEnrichment(FIGMA_URL);
    // 14px → --font-size-sm, weight 600 → --font-weight-semibold
    expect(result?.layoutContext).toContain('--font-size-sm');
    expect(result?.layoutContext).toContain('--font-weight-semibold');
  });

  it('returns enrichment with empty layoutContext when node fetch fails', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.figma.com/v1/images/')) {
        return new Response(JSON.stringify({ images: { '1:2': CDN_URL }, err: null }));
      }
      if (url.includes('api.figma.com/v1/files/')) {
        return new Response('Internal Server Error', { status: 500 });
      }
      if (url === CDN_URL) {
        return new Response(PNG_BYTES);
      }
      return new Response('Not Found', { status: 404 });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await fetchFigmaEnrichment(FIGMA_URL);
    expect(result).not.toBeNull();
    expect(result?.base64).toBe(PNG_BYTES.toString('base64'));
    expect(result?.layoutContext).toBe('');
  });

  it('returns null when the image fetch fails even if node fetch succeeds', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.figma.com/v1/images/')) {
        return new Response('Forbidden', { status: 403 });
      }
      if (url.includes('api.figma.com/v1/files/')) {
        return new Response(JSON.stringify({ nodes: { '1:2': { document: MOCK_NODE } } }));
      }
      return new Response('Not Found', { status: 404 });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(await fetchFigmaEnrichment(FIGMA_URL)).toBeNull();
  });
});
