export interface DesignToken {
  name: string;
  value: string;
  category: 'color' | 'spacing' | 'typography' | 'border' | 'shadow' | 'fintech';
  description?: string;
}

export const TOKENS: DesignToken[] = [
  // ── Primary palette ──────────────────────────────────────────────────────
  { name: '--color-primary-50',  value: '#EEF2FF', category: 'color', description: 'Primary tint' },
  { name: '--color-primary-100', value: '#E0E7FF', category: 'color' },
  { name: '--color-primary-200', value: '#C7D2FE', category: 'color' },
  { name: '--color-primary-500', value: '#4F46E5', category: 'color', description: 'Main brand colour' },
  { name: '--color-primary-600', value: '#4338CA', category: 'color', description: 'Brand hover/active' },
  { name: '--color-primary-700', value: '#3730A3', category: 'color' },

  // ── Semantic ─────────────────────────────────────────────────────────────
  { name: '--color-success',       value: '#10B981', category: 'color' },
  { name: '--color-success-light', value: '#D1FAE5', category: 'color' },
  { name: '--color-success-dark',  value: '#065F46', category: 'color' },
  { name: '--color-danger',        value: '#EF4444', category: 'color' },
  { name: '--color-danger-light',  value: '#FEE2E2', category: 'color' },
  { name: '--color-danger-dark',   value: '#991B1B', category: 'color' },
  { name: '--color-warning',       value: '#F59E0B', category: 'color' },
  { name: '--color-warning-light', value: '#FEF3C7', category: 'color' },
  { name: '--color-warning-dark',  value: '#92400E', category: 'color' },
  { name: '--color-info',          value: '#3B82F6', category: 'color' },
  { name: '--color-info-light',    value: '#DBEAFE', category: 'color' },

  // ── Neutral scale ────────────────────────────────────────────────────────
  { name: '--color-neutral-0',   value: '#FFFFFF', category: 'color' },
  { name: '--color-neutral-50',  value: '#F9FAFB', category: 'color' },
  { name: '--color-neutral-100', value: '#F3F4F6', category: 'color' },
  { name: '--color-neutral-200', value: '#E5E7EB', category: 'color' },
  { name: '--color-neutral-300', value: '#D1D5DB', category: 'color' },
  { name: '--color-neutral-400', value: '#9CA3AF', category: 'color' },
  { name: '--color-neutral-500', value: '#6B7280', category: 'color' },
  { name: '--color-neutral-600', value: '#4B5563', category: 'color' },
  { name: '--color-neutral-700', value: '#374151', category: 'color' },
  { name: '--color-neutral-800', value: '#1F2937', category: 'color' },
  { name: '--color-neutral-900', value: '#111827', category: 'color' },

  // ── Fintech: transaction status ───────────────────────────────────────────
  { name: '--color-status-pending',    value: '#F59E0B', category: 'fintech', description: 'Pending/in-progress' },
  { name: '--color-status-completed',  value: '#10B981', category: 'fintech', description: 'Successful transaction' },
  { name: '--color-status-failed',     value: '#EF4444', category: 'fintech', description: 'Failed/declined' },
  { name: '--color-status-refunded',   value: '#8B5CF6', category: 'fintech', description: 'Refunded' },
  { name: '--color-status-processing', value: '#3B82F6', category: 'fintech', description: 'Processing / authorised' },
  { name: '--color-status-cancelled',  value: '#6B7280', category: 'fintech', description: 'Cancelled' },

  // ── Fintech: card brands ─────────────────────────────────────────────────
  { name: '--color-card-visa',              value: '#1A1F71', category: 'fintech' },
  { name: '--color-card-mastercard-red',    value: '#EB001B', category: 'fintech' },
  { name: '--color-card-mastercard-orange', value: '#F79E1B', category: 'fintech' },
  { name: '--color-card-amex',              value: '#2E77BC', category: 'fintech' },

  // ── Fintech: KYC ─────────────────────────────────────────────────────────
  { name: '--color-kyc-pending',  value: '#F59E0B', category: 'fintech' },
  { name: '--color-kyc-approved', value: '#10B981', category: 'fintech' },
  { name: '--color-kyc-rejected', value: '#EF4444', category: 'fintech' },

  // ── Spacing (4 px grid) ───────────────────────────────────────────────────
  { name: '--spacing-1',  value: '4px',  category: 'spacing' },
  { name: '--spacing-2',  value: '8px',  category: 'spacing' },
  { name: '--spacing-3',  value: '12px', category: 'spacing' },
  { name: '--spacing-4',  value: '16px', category: 'spacing' },
  { name: '--spacing-5',  value: '20px', category: 'spacing' },
  { name: '--spacing-6',  value: '24px', category: 'spacing' },
  { name: '--spacing-8',  value: '32px', category: 'spacing' },
  { name: '--spacing-10', value: '40px', category: 'spacing' },
  { name: '--spacing-12', value: '48px', category: 'spacing' },
  { name: '--spacing-16', value: '64px', category: 'spacing' },

  // ── Typography ───────────────────────────────────────────────────────────
  { name: '--font-size-xs',   value: '12px', category: 'typography' },
  { name: '--font-size-sm',   value: '14px', category: 'typography' },
  { name: '--font-size-base', value: '16px', category: 'typography' },
  { name: '--font-size-lg',   value: '18px', category: 'typography' },
  { name: '--font-size-xl',   value: '20px', category: 'typography' },
  { name: '--font-size-2xl',  value: '24px', category: 'typography' },
  { name: '--font-size-3xl',  value: '30px', category: 'typography' },
  { name: '--font-weight-normal',   value: '400', category: 'typography' },
  { name: '--font-weight-medium',   value: '500', category: 'typography' },
  { name: '--font-weight-semibold', value: '600', category: 'typography' },
  { name: '--font-weight-bold',     value: '700', category: 'typography' },
  { name: '--line-height-tight',   value: '1.25', category: 'typography' },
  { name: '--line-height-normal',  value: '1.5',  category: 'typography' },
  { name: '--line-height-relaxed', value: '1.75', category: 'typography' },

  // ── Border ───────────────────────────────────────────────────────────────
  { name: '--radius-sm',   value: '4px',    category: 'border' },
  { name: '--radius-md',   value: '8px',    category: 'border' },
  { name: '--radius-lg',   value: '12px',   category: 'border' },
  { name: '--radius-xl',   value: '16px',   category: 'border' },
  { name: '--radius-full', value: '9999px', category: 'border' },
  { name: '--border-width-1', value: '1px', category: 'border' },
  { name: '--border-width-2', value: '2px', category: 'border' },

  // ── Shadows ──────────────────────────────────────────────────────────────
  { name: '--shadow-sm', value: '0 1px 2px rgba(0,0,0,0.05)',   category: 'shadow' },
  { name: '--shadow-md', value: '0 4px 6px rgba(0,0,0,0.07)',   category: 'shadow' },
  { name: '--shadow-lg', value: '0 10px 15px rgba(0,0,0,0.10)', category: 'shadow' },
  { name: '--shadow-xl', value: '0 20px 25px rgba(0,0,0,0.10)', category: 'shadow' },
];

/** Set of all valid CSS variable names — used by the validator for static checking. */
export const TOKEN_NAMES = new Set(TOKENS.map((t) => t.name));

export function getTokensByCategory(category: DesignToken['category']): DesignToken[] {
  return TOKENS.filter((t) => t.category === category);
}

/** Returns a compact string suitable for injection into LLM system prompts. */
export function formatTokensForPrompt(): string {
  const lines: string[] = [];
  const byCategory = new Map<string, DesignToken[]>();
  for (const token of TOKENS) {
    const bucket = byCategory.get(token.category) ?? [];
    bucket.push(token);
    byCategory.set(token.category, bucket);
  }
  for (const [cat, tokens] of byCategory) {
    lines.push(`\n## ${cat.toUpperCase()}`);
    for (const t of tokens) {
      lines.push(`  ${t.name}: ${t.value}${t.description ? `  /* ${t.description} */` : ''}`);
    }
  }
  return lines.join('\n');
}

/** Extracts all CSS variable references from a block of source code. */
export function extractTokenRefsFromCode(code: string): string[] {
  const matches = code.matchAll(/var\((--[a-zA-Z0-9-]+)\)/g);
  return [...new Set([...matches].map((m) => m[1]))];
}
