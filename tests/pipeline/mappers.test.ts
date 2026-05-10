import { describe, it, expect } from 'vitest';
import { toParserInput, toGapAnalystInput, toCodeGeneratorInput, toValidatorInput } from '../../src/pipeline/mappers';
import type { FigmaOutput, ParserOutput, GapAnalysisOutput, CodeGenerationOutput } from '../../src/utils/schemas';

// ── Shared fixtures ───────────────────────────────────────────────────────────

const parserOutput: ParserOutput = {
  component: {
    name:             'CreditCardForm',
    type:             'form',
    business_context: 'Handles card payment entry in a checkout flow',
  },
  extraction: {
    specified_states:  ['default', 'loading', 'error'],
    tokens_referenced: ['--color-primary-500', '--color-danger'],
    constraints:       ['16-digit card number', 'Luhn validation'],
  },
};

const gapOutput: GapAnalysisOutput = {
  gap_analysis: {
    missing_states:     ['disabled', 'success', 'declined'],
    accessibility_gaps: ['missing aria-invalid on inputs', 'no aria-live for errors'],
    responsive_gaps:    ['stacked layout on mobile not specified'],
    recommendations:    ['add autocomplete attributes', 'show inline field errors'],
  },
};

const codeOutput: CodeGenerationOutput = {
  generated_code: {
    framework:      'React',
    files:          [
      { filename: 'CreditCardForm.tsx',        content: 'export const CreditCardForm = () => null;' },
      { filename: 'CreditCardForm.module.css', content: '.form { color: var(--color-primary-500); }' },
      { filename: 'CreditCardForm.types.ts',   content: 'export interface CreditCardFormProps {}' },
    ],
    states_covered: ['default', 'loading', 'error', 'disabled', 'success', 'declined'],
    tokens_used:    ['--color-primary-500'],
  },
};

// ── toParserInput ─────────────────────────────────────────────────────────────

const figmaEnrichment: FigmaOutput = {
  base64:        'abc123',
  mimeType:      'image/png',
  layoutContext: '\n\n--- Figma Layout Tree: Card (FRAME) ---\nFRAME "Card"\n---',
};

const figmaEnrichmentNoLayout: FigmaOutput = {
  base64:        'abc123',
  mimeType:      'image/png',
  layoutContext: '',
};

describe('toParserInput', () => {
  it('appends layoutContext to description when present', () => {
    const input = toParserInput('A payment card', figmaEnrichment);
    expect(input.description).toContain('A payment card');
    expect(input.description).toContain('Figma Layout Tree');
  });

  it('uses plain description when layoutContext is empty', () => {
    const input = toParserInput('A payment card', figmaEnrichmentNoLayout);
    expect(input.description).toBe('A payment card');
  });

  it('forwards base64 image from enrichment', () => {
    const input = toParserInput('A payment card', figmaEnrichment);
    expect(input.imageBase64).toBe('abc123');
  });

  it('forwards mimeType from enrichment', () => {
    const input = toParserInput('A payment card', figmaEnrichment);
    expect(input.imageMimeType).toBe('image/png');
  });
});

// ── toGapAnalystInput ─────────────────────────────────────────────────────────

describe('toGapAnalystInput', () => {
  it('maps component_name from parser output', () => {
    const input = toGapAnalystInput(parserOutput);
    expect(input.component_name).toBe('CreditCardForm');
  });

  it('maps component_type from parser output', () => {
    const input = toGapAnalystInput(parserOutput);
    expect(input.component_type).toBe('form');
  });

  it('maps business_context from parser output', () => {
    const input = toGapAnalystInput(parserOutput);
    expect(input.business_context).toBe(parserOutput.component.business_context);
  });

  it('maps specified_states from parser extraction', () => {
    const input = toGapAnalystInput(parserOutput);
    expect(input.specified_states).toEqual(['default', 'loading', 'error']);
  });

  it('maps constraints from parser extraction', () => {
    const input = toGapAnalystInput(parserOutput);
    expect(input.constraints).toEqual(['16-digit card number', 'Luhn validation']);
  });
});

// ── toCodeGeneratorInput ──────────────────────────────────────────────────────

describe('toCodeGeneratorInput', () => {
  it('merges specified_states and missing_states into all_states', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.all_states).toEqual([
      'default', 'loading', 'error',        // from parser
      'disabled', 'success', 'declined',    // from gap
    ]);
  });

  it('passes banned_tokens through', () => {
    const banned = ['--color-fake-token', '--spacing-999'];
    const input = toCodeGeneratorInput(parserOutput, gapOutput, banned);
    expect(input.banned_tokens).toEqual(banned);
  });

  it('sets banned_tokens to empty array when none provided', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.banned_tokens).toEqual([]);
  });

  it('maps accessibility_gaps from gap output', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.accessibility_gaps).toEqual(gapOutput.gap_analysis.accessibility_gaps);
  });

  it('maps responsive_gaps from gap output', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.responsive_gaps).toEqual(gapOutput.gap_analysis.responsive_gaps);
  });

  it('maps recommendations from gap output', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.recommendations).toEqual(gapOutput.gap_analysis.recommendations);
  });

  it('maps component metadata from parser output', () => {
    const input = toCodeGeneratorInput(parserOutput, gapOutput, []);
    expect(input.component_name).toBe('CreditCardForm');
    expect(input.component_type).toBe('form');
    expect(input.business_context).toBe(parserOutput.component.business_context);
    expect(input.constraints).toEqual(parserOutput.extraction.constraints);
  });
});

// ── toValidatorInput ──────────────────────────────────────────────────────────

describe('toValidatorInput', () => {
  it('passes generated_files from code output', () => {
    const input = toValidatorInput(parserOutput, gapOutput, codeOutput);
    expect(input.generated_files).toEqual(codeOutput.generated_code.files);
  });

  it('merges specified_states and missing_states into all_expected_states', () => {
    const input = toValidatorInput(parserOutput, gapOutput, codeOutput);
    expect(input.all_expected_states).toEqual([
      'default', 'loading', 'error',
      'disabled', 'success', 'declined',
    ]);
  });

  it('maps accessibility_gaps from gap output', () => {
    const input = toValidatorInput(parserOutput, gapOutput, codeOutput);
    expect(input.accessibility_gaps).toEqual(gapOutput.gap_analysis.accessibility_gaps);
  });

  it('produces the correct number of expected states', () => {
    const input = toValidatorInput(parserOutput, gapOutput, codeOutput);
    const totalStates =
      parserOutput.extraction.specified_states.length +
      gapOutput.gap_analysis.missing_states.length;
    expect(input.all_expected_states).toHaveLength(totalStates);
  });
});
