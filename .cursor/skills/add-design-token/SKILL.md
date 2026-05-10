---
name: add-design-token
description: Add a new CSS design token to the figma-to-component-gen token registry. Use when the user wants to add a colour, spacing value, typography token, or any new CSS variable to the design system.
---

# Add a Design Token

All tokens live exclusively in `src/design-system/tokens.ts`.

## Step 1 — Add to the TOKENS array

Open `src/design-system/tokens.ts` and add an entry to the `TOKENS` array in the
correct category section:

```typescript
{ name: '--color-risk-high', value: '#DC2626', category: 'fintech', description: 'High risk indicator' },
```

**Required fields:** `name`, `value`, `category`
**Optional:** `description` (shown in LLM prompts — add it for non-obvious tokens)

## Token naming convention

```
--color-{semantic}-{scale}      --color-primary-500
--color-status-{status}         --color-status-pending
--color-{domain}-{key}          --color-card-visa, --color-kyc-approved
--spacing-{step}                --spacing-4  (4px grid)
--font-size-{t-shirt}           --font-size-sm
--font-weight-{name}            --font-weight-semibold
--radius-{size}                 --radius-md
--shadow-{size}                 --shadow-sm
```

## Category values

| Category | When to use |
|---|---|
| `color` | Generic palette colors |
| `spacing` | Spacing scale values |
| `typography` | Font size, weight, line-height |
| `border` | Border radius, border width |
| `shadow` | Box shadow values |
| `fintech` | Domain-specific (status badges, card brands, KYC) |

## Step 2 — Verify

```bash
npm run build
```

Zero errors = token is valid. The token is now:
- Injected into Stage 1 (Parser) and Stage 3 (Code Generator) system prompts automatically
- Validated by Stage 4 (Validator) static analysis automatically

No other files need to change.

## Example — adding a risk-level colour set

```typescript
// in TOKENS array, fintech section:
{ name: '--color-risk-low',    value: '#10B981', category: 'fintech', description: 'Low risk' },
{ name: '--color-risk-medium', value: '#F59E0B', category: 'fintech', description: 'Medium risk' },
{ name: '--color-risk-high',   value: '#EF4444', category: 'fintech', description: 'High risk' },
```
