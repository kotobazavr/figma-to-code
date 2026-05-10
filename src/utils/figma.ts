/**
 * Figma REST API integration (optional enrichment).
 *
 * fetchFigmaEnrichment() is the main entry point. Given a Figma node URL it
 * returns two complementary pieces of data that are fed into Stage 1:
 *
 *   imageBase64   — PNG export of the node at 2× scale.
 *                   Gives the Parser agent a pixel-accurate visual reference.
 *
 *   layoutContext — Human-readable, token-mapped layout tree extracted from
 *                   the Figma node JSON (auto-layout, fills, typography,
 *                   spacing, radius).  Appended to the description so all
 *                   downstream stages can reason about the exact design
 *                   without guessing from the raster image.
 *
 * Requires FIGMA_ACCESS_TOKEN in the environment.
 */

import { TOKENS } from '../design-system/tokens';
import type { FigmaOutput } from './schemas';

// ── Public interfaces ─────────────────────────────────────────────────────────

export interface FigmaImageResult {
  base64: string;
  mimeType: 'image/png';
}

// ── Private Figma API types ───────────────────────────────────────────────────

interface FigmaColor {
  r: number;   // 0–1 float
  g: number;
  b: number;
  a?: number;
}

interface FigmaNode {
  id:   string;
  name: string;
  type: string;

  // Fills
  fills?: Array<{ type: string; color?: FigmaColor; opacity?: number }>;

  // Typography (TEXT nodes)
  style?: {
    fontFamily?: string;
    fontSize?:   number;
    fontWeight?: number;
  };

  // Auto-layout
  layoutMode?:              'HORIZONTAL' | 'VERTICAL' | 'NONE';
  primaryAxisAlignItems?:   'MIN' | 'MAX' | 'CENTER' | 'SPACE_BETWEEN';
  counterAxisAlignItems?:   'MIN' | 'MAX' | 'CENTER' | 'BASELINE';

  // Spacing
  paddingLeft?:   number;
  paddingRight?:  number;
  paddingTop?:    number;
  paddingBottom?: number;
  itemSpacing?:   number;

  // Border
  cornerRadius?: number;

  // Recursive children
  children?: FigmaNode[];
}

interface FigmaNodesResponse {
  nodes: Record<string, { document: FigmaNode } | null>;
}

interface FigmaImageExportResponse {
  images: Record<string, string | null>;
  err:    string | null;
}

// ── Token mapping lookup tables (built once at module load) ───────────────────

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

function rgbDist(a: Rgb, b: Rgb): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

const COLOR_TOKENS = TOKENS
  .filter((t) => t.category === 'color' || t.category === 'fintech')
  .flatMap((t) => { const rgb = parseHex(t.value); return rgb ? [{ name: t.name, rgb }] : []; });

const SPACING_TOKENS = TOKENS
  .filter((t) => t.category === 'spacing')
  .map((t) => ({ name: t.name, px: parseInt(t.value, 10) }));

const FONT_SIZE_TOKENS = TOKENS
  .filter((t) => t.name.startsWith('--font-size-'))
  .map((t) => ({ name: t.name, px: parseInt(t.value, 10) }));

const FONT_WEIGHT_TOKENS = TOKENS
  .filter((t) => t.name.startsWith('--font-weight-'))
  .map((t) => ({ name: t.name, value: parseInt(t.value, 10) }));

const RADIUS_TOKENS = TOKENS
  .filter((t) => t.name.startsWith('--radius-') && t.name !== '--radius-full')
  .map((t) => ({ name: t.name, px: parseInt(t.value, 10) }));

// ── Mapping helpers ───────────────────────────────────────────────────────────

/** Maps 0–1 Figma RGB floats to the nearest colour token (within ≤30 RGB units). */
function mapColor(r: number, g: number, b: number): string {
  const rgb: Rgb = [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  let best = COLOR_TOKENS[0];
  let minDist = Infinity;
  for (const t of COLOR_TOKENS) {
    const d = rgbDist(rgb, t.rgb);
    if (d < minDist) { minDist = d; best = t; }
  }
  if (minDist <= 30) return best.name;
  const hex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/** Maps a pixel spacing value to the nearest spacing token (within ≤2 px). */
function mapSpacing(px: number): string {
  if (px === 0) return '0';
  const best = SPACING_TOKENS.reduce((b, t) =>
    Math.abs(t.px - px) < Math.abs(b.px - px) ? t : b,
  );
  return Math.abs(best.px - px) <= 2 ? best.name : `${px}px`;
}

/** Maps a font-size pixel value to the nearest font-size token (within ≤1 px). */
function mapFontSize(px: number): string {
  const best = FONT_SIZE_TOKENS.reduce((b, t) =>
    Math.abs(t.px - px) < Math.abs(b.px - px) ? t : b,
  );
  return Math.abs(best.px - px) <= 1 ? best.name : `${px}px`;
}

/** Maps a numeric font weight to the matching font-weight token. */
function mapFontWeight(weight: number): string {
  const best = FONT_WEIGHT_TOKENS.reduce((b, t) =>
    Math.abs(t.value - weight) < Math.abs(b.value - weight) ? t : b,
  );
  return best.name;
}

/** Maps a corner-radius pixel value to the nearest radius token (within ≤2 px). */
function mapRadius(px: number): string {
  if (px === 0) return '0';
  if (px >= 9999) return '--radius-full';
  const best = RADIUS_TOKENS.reduce((b, t) =>
    Math.abs(t.px - px) < Math.abs(b.px - px) ? t : b,
  );
  return Math.abs(best.px - px) <= 2 ? best.name : `${px}px`;
}

// ── URL parser ────────────────────────────────────────────────────────────────

/**
 * Parses a Figma URL and returns { fileKey, nodeId } or null.
 *
 * Supported formats:
 *   https://www.figma.com/file/<fileKey>/...?node-id=<nodeId>
 *   https://www.figma.com/design/<fileKey>/...?node-id=<nodeId>
 */
export function parseFigmaUrl(url: string): { fileKey: string; nodeId: string } | null {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith('figma.com')) return null;

    const segments = u.pathname.split('/').filter(Boolean);
    const fileIdx  = segments.findIndex((s) => s === 'file' || s === 'design');
    if (fileIdx === -1 || !segments[fileIdx + 1]) return null;

    return {
      fileKey: segments[fileIdx + 1],
      nodeId:  u.searchParams.get('node-id') ?? '',
    };
  } catch {
    return null;
  }
}

// ── Internal fetch helpers ────────────────────────────────────────────────────

async function fetchImageForNode(
  fileKey: string,
  nodeId:  string,
  token:   string,
): Promise<FigmaImageResult | null> {
  const exportUrl =
    `https://api.figma.com/v1/images/${fileKey}` +
    `?ids=${encodeURIComponent(nodeId)}&format=png&scale=2`;

  const exportRes = await fetch(exportUrl, { headers: { 'X-Figma-Token': token } });
  if (!exportRes.ok) {
    console.warn(`[figma] Image export API returned ${exportRes.status}: ${await exportRes.text()}`);
    return null;
  }

  const exportData = (await exportRes.json()) as FigmaImageExportResponse;
  if (exportData.err) {
    console.warn(`[figma] Figma image export error: ${exportData.err}`);
    return null;
  }

  const imageUrl = Object.values(exportData.images)[0];
  if (!imageUrl) {
    console.warn('[figma] Figma returned no image URL for node — node may not be renderable');
    return null;
  }

  const imageRes = await fetch(imageUrl);
  if (!imageRes.ok) {
    console.warn(`[figma] Failed to download node image from CDN: ${imageRes.status}`);
    return null;
  }

  return { base64: Buffer.from(await imageRes.arrayBuffer()).toString('base64'), mimeType: 'image/png' };
}

async function fetchNodeTree(
  fileKey: string,
  nodeId:  string,
  token:   string,
): Promise<FigmaNode | null> {
  const url = `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`;
  const res = await fetch(url, { headers: { 'X-Figma-Token': token } });

  if (!res.ok) {
    console.warn(`[figma] Nodes API returned ${res.status}: ${await res.text()}`);
    return null;
  }

  const data  = (await res.json()) as FigmaNodesResponse;
  const entry = Object.values(data.nodes ?? {})[0];
  return entry ? entry.document : null;
}

// ── Layout tree builder ───────────────────────────────────────────────────────

const LAYOUT_JUSTIFY: Record<string, string> = {
  MIN:           'start',
  MAX:           'end',
  CENTER:        'center',
  SPACE_BETWEEN: 'space-between',
};

const MAX_DEPTH = 5;

function buildNodeLines(node: FigmaNode, depth: number): string[] {
  if (depth > MAX_DEPTH) return [];

  const indent = '  '.repeat(depth);
  const lines:  string[] = [];

  lines.push(`${indent}${node.type} "${node.name}"`);

  // Auto-layout
  if (node.layoutMode && node.layoutMode !== 'NONE') {
    const dir      = node.layoutMode === 'HORIZONTAL' ? 'row' : 'column';
    const gap      = mapSpacing(node.itemSpacing   ?? 0);
    const pt       = mapSpacing(node.paddingTop    ?? 0);
    const pr       = mapSpacing(node.paddingRight  ?? 0);
    const pb       = mapSpacing(node.paddingBottom ?? 0);
    const pl       = mapSpacing(node.paddingLeft   ?? 0);
    const justify  = LAYOUT_JUSTIFY[node.primaryAxisAlignItems ?? 'MIN'] ?? 'start';
    const align    = (node.counterAxisAlignItems ?? 'MIN').toLowerCase();

    const paddingStr = (pt === pr && pr === pb && pb === pl)
      ? `padding: ${pt}`
      : `padding: ${pt} ${pr} ${pb} ${pl}`;

    lines.push(`${indent}  layout: ${dir}, ${paddingStr}, gap: ${gap}, justify: ${justify}, align: ${align}`);
  }

  // Fills
  const solidFills = (node.fills ?? []).filter((f) => f.type === 'SOLID' && f.color);
  for (const fill of solidFills) {
    const { r, g, b } = fill.color!;
    lines.push(`${indent}  fill: ${mapColor(r, g, b)}`);
  }

  // Corner radius
  if (node.cornerRadius && node.cornerRadius > 0) {
    lines.push(`${indent}  radius: ${mapRadius(node.cornerRadius)}`);
  }

  // Typography
  if (node.type === 'TEXT' && node.style) {
    const parts: string[] = [];
    if (node.style.fontSize)   parts.push(mapFontSize(node.style.fontSize));
    if (node.style.fontWeight) parts.push(mapFontWeight(node.style.fontWeight));
    if (parts.length) lines.push(`${indent}  font: ${parts.join(' / ')}`);
  }

  // Children
  for (const child of node.children ?? []) {
    lines.push(...buildNodeLines(child, depth + 1));
  }

  return lines;
}

function buildLayoutContext(root: FigmaNode): string {
  const lines = [
    `\n\n--- Figma Layout Tree: ${root.name} (${root.type}) ---`,
    ...buildNodeLines(root, 0),
    '---',
  ];
  return lines.join('\n');
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Fetches the rendered PNG export for a Figma node.
 * Kept as a standalone export for cases where only the visual is needed.
 */
export async function fetchFigmaImage(url: string): Promise<FigmaImageResult | null> {
  const parsed = parseFigmaUrl(url);
  if (!parsed) return null;

  const token = process.env.FIGMA_ACCESS_TOKEN;
  if (!token) {
    console.warn('[figma] FIGMA_ACCESS_TOKEN not set — skipping Figma image fetch');
    return null;
  }

  const { fileKey, nodeId } = parsed;
  if (!nodeId) {
    console.warn('[figma] No node-id in Figma URL — cannot export a specific node image');
    return null;
  }

  return fetchImageForNode(fileKey, nodeId, token);
}

/**
 * Full enrichment: fetches the PNG image and the recursive layout tree in
 * parallel and returns both.  This is the function the Figma agent uses.
 *
 * Returns null when the URL is invalid, the token is missing, or no node-id
 * is present.  If only the node fetch fails, the image still goes through
 * with an empty layoutContext.
 */
export async function fetchFigmaEnrichment(url: string): Promise<FigmaOutput | null> {
  const parsed = parseFigmaUrl(url);
  if (!parsed) return null;

  const token = process.env.FIGMA_ACCESS_TOKEN;
  if (!token) {
    console.warn('[figma] FIGMA_ACCESS_TOKEN not set — skipping Figma enrichment');
    return null;
  }

  const { fileKey, nodeId } = parsed;
  if (!nodeId) {
    console.warn('[figma] No node-id in Figma URL — cannot enrich without a specific node');
    return null;
  }

  const [imageResult, nodeTree] = await Promise.all([
    fetchImageForNode(fileKey, nodeId, token),
    fetchNodeTree(fileKey, nodeId, token),
  ]);

  if (!imageResult) return null;

  return {
    ...imageResult,
    layoutContext: nodeTree ? buildLayoutContext(nodeTree) : '',
  };
}
