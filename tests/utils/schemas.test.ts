import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  zodToJsonSchema,
  ParserInputSchema,
  GapAnalystInputSchema,
  CodeGeneratorInputSchema,
  ValidatorInputSchema,
} from '../../src/utils/schemas';

// ── zodToJsonSchema ───────────────────────────────────────────────────────────

describe('zodToJsonSchema', () => {
  it('converts a ZodObject to a JSON Schema object shape', () => {
    const schema = z.object({ name: z.string(), age: z.number() });
    const json = zodToJsonSchema(schema);
    expect(json.type).toBe('object');
    expect(json.properties).toBeDefined();
  });

  it('marks all non-optional fields as required', () => {
    const schema = z.object({ required: z.string(), opt: z.string().optional() });
    const json = zodToJsonSchema(schema) as { required: string[] };
    expect(json.required).toContain('required');
    expect(json.required).not.toContain('opt');
  });

  it('converts ZodString with description', () => {
    const schema = z.object({ label: z.string().describe('A human label') });
    const json = zodToJsonSchema(schema) as { properties: Record<string, { description?: string }> };
    expect(json.properties.label.description).toBe('A human label');
  });

  it('converts ZodEnum to string type with enum values', () => {
    const schema = z.object({ color: z.enum(['red', 'green', 'blue']) });
    const json = zodToJsonSchema(schema) as {
      properties: Record<string, { type: string; enum: string[] }>;
    };
    expect(json.properties.color.type).toBe('string');
    expect(json.properties.color.enum).toEqual(['red', 'green', 'blue']);
  });

  it('converts ZodBoolean', () => {
    const schema = z.object({ active: z.boolean() });
    const json = zodToJsonSchema(schema) as { properties: Record<string, { type: string }> };
    expect(json.properties.active.type).toBe('boolean');
  });

  it('converts ZodArray with item schema', () => {
    const schema = z.object({ tags: z.array(z.string()) });
    const json = zodToJsonSchema(schema) as {
      properties: Record<string, { type: string; items: { type: string } }>;
    };
    expect(json.properties.tags.type).toBe('array');
    expect(json.properties.tags.items.type).toBe('string');
  });

  it('converts ZodLiteral', () => {
    const schema = z.object({ framework: z.literal('React') });
    const json = zodToJsonSchema(schema) as {
      properties: Record<string, { enum: unknown[] }>;
    };
    expect(json.properties.framework.enum).toEqual(['React']);
  });
});

// ── Schema validation ─────────────────────────────────────────────────────────

describe('ParserInputSchema', () => {
  it('accepts a valid description-only input', () => {
    expect(() =>
      ParserInputSchema.parse({ description: 'A payment card form' }),
    ).not.toThrow();
  });

  it('accepts an input with all optional fields', () => {
    expect(() =>
      ParserInputSchema.parse({
        description:   'A payment card form',
        imageBase64:   'base64data',
        imageMimeType: 'image/png',
      }),
    ).not.toThrow();
  });

  it('rejects an invalid imageMimeType', () => {
    expect(() =>
      ParserInputSchema.parse({ description: 'x', imageMimeType: 'image/bmp' }),
    ).toThrow();
  });

  it('rejects missing description', () => {
    expect(() => ParserInputSchema.parse({})).toThrow();
  });
});

describe('GapAnalystInputSchema', () => {
  const valid = {
    component_name:   'PaymentCard',
    component_type:   'card',
    business_context: 'Shows payment details',
    specified_states: ['loading', 'error'],
    constraints:      ['must mask card number'],
  };

  it('accepts a valid input', () => {
    expect(() => GapAnalystInputSchema.parse(valid)).not.toThrow();
  });

  it('rejects an invalid component_type', () => {
    expect(() =>
      GapAnalystInputSchema.parse({ ...valid, component_type: 'unknown' }),
    ).toThrow();
  });

  it('rejects missing required fields', () => {
    const { component_name: _, ...rest } = valid;
    expect(() => GapAnalystInputSchema.parse(rest)).toThrow();
  });
});

describe('CodeGeneratorInputSchema', () => {
  const valid = {
    component_name:     'PaymentCard',
    component_type:     'card',
    business_context:   'Shows payment details',
    constraints:        [],
    all_states:         ['loading', 'error', 'default'],
    accessibility_gaps: [],
    responsive_gaps:    [],
    recommendations:    [],
    banned_tokens:      [],
  };

  it('accepts a fully valid input', () => {
    expect(() => CodeGeneratorInputSchema.parse(valid)).not.toThrow();
  });

  it('rejects missing all_states', () => {
    const { all_states: _, ...rest } = valid;
    expect(() => CodeGeneratorInputSchema.parse(rest)).toThrow();
  });
});

describe('ValidatorInputSchema', () => {
  const valid = {
    generated_files:     [{ filename: 'Card.tsx', content: '.card {}' }],
    all_expected_states: ['loading', 'error'],
    accessibility_gaps:  ['missing aria-label'],
  };

  it('accepts a valid input', () => {
    expect(() => ValidatorInputSchema.parse(valid)).not.toThrow();
  });

  it('rejects a generated_files entry missing content', () => {
    expect(() =>
      ValidatorInputSchema.parse({
        ...valid,
        generated_files: [{ filename: 'Card.tsx' }],
      }),
    ).toThrow();
  });
});
