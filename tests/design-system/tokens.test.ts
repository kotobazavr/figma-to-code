import { describe, it, expect } from 'vitest';
import { TOKEN_NAMES, extractTokenRefsFromCode } from '../../src/design-system/tokens';

describe('TOKEN_NAMES', () => {
  it('contains well-known colour tokens', () => {
    expect(TOKEN_NAMES.has('--color-primary-500')).toBe(true);
    expect(TOKEN_NAMES.has('--color-danger')).toBe(true);
    expect(TOKEN_NAMES.has('--color-success')).toBe(true);
  });

  it('contains fintech domain tokens', () => {
    expect(TOKEN_NAMES.has('--color-status-pending')).toBe(true);
    expect(TOKEN_NAMES.has('--color-card-visa')).toBe(true);
    expect(TOKEN_NAMES.has('--color-kyc-approved')).toBe(true);
  });

  it('contains spacing tokens', () => {
    expect(TOKEN_NAMES.has('--spacing-4')).toBe(true);
    expect(TOKEN_NAMES.has('--spacing-8')).toBe(true);
  });

  it('contains typography tokens', () => {
    expect(TOKEN_NAMES.has('--font-size-sm')).toBe(true);
    expect(TOKEN_NAMES.has('--font-weight-semibold')).toBe(true);
  });

  it('does NOT contain invented token names', () => {
    expect(TOKEN_NAMES.has('--color-brand-pink')).toBe(false);
    expect(TOKEN_NAMES.has('--spacing-999')).toBe(false);
    expect(TOKEN_NAMES.has('--made-up-token')).toBe(false);
  });
});

describe('extractTokenRefsFromCode', () => {
  it('extracts a single var() reference', () => {
    const code = 'color: var(--color-primary-500);';
    expect(extractTokenRefsFromCode(code)).toEqual(['--color-primary-500']);
  });

  it('extracts multiple distinct references', () => {
    const code = `
      color: var(--color-primary-500);
      background: var(--color-neutral-0);
      padding: var(--spacing-4);
    `;
    const refs = extractTokenRefsFromCode(code);
    expect(refs).toContain('--color-primary-500');
    expect(refs).toContain('--color-neutral-0');
    expect(refs).toContain('--spacing-4');
  });

  it('deduplicates repeated references', () => {
    const code = `
      color: var(--color-primary-500);
      border-color: var(--color-primary-500);
    `;
    const refs = extractTokenRefsFromCode(code);
    expect(refs.filter((r) => r === '--color-primary-500')).toHaveLength(1);
  });

  it('returns an empty array when there are no var() calls', () => {
    const code = 'color: #FF0000; background: white;';
    expect(extractTokenRefsFromCode(code)).toEqual([]);
  });

  it('returns an empty array for an empty string', () => {
    expect(extractTokenRefsFromCode('')).toEqual([]);
  });

  it('extracts references from multi-file content joined by newlines', () => {
    const code = [
      'color: var(--color-danger);',
      '.skeleton { background: var(--color-neutral-200); }',
    ].join('\n');
    const refs = extractTokenRefsFromCode(code);
    expect(refs).toContain('--color-danger');
    expect(refs).toContain('--color-neutral-200');
  });
});
