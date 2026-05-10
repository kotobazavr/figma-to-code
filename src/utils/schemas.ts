import { z } from 'zod';

// ── Shared primitives ─────────────────────────────────────────────────────────

export const ComponentTypeSchema = z.enum(['form', 'card', 'table', 'modal', 'page', 'wizard', 'other']);

// ── Stage agent inputs ────────────────────────────────────────────────────────
//
// Each agent receives a dedicated input type assembled by a mapper in
// src/pipeline/mappers.ts.  Agents never import another agent's output type.

export const FigmaInputSchema = z.object({
  figmaUrl: z.string(),
});

export const ParserInputSchema = z.object({
  description:   z.string(),
  imageBase64:   z.string().optional(),
  imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/gif', 'image/webp']).optional(),
});

export const GapAnalystInputSchema = z.object({
  component_name:   z.string(),
  component_type:   ComponentTypeSchema,
  business_context: z.string(),
  specified_states: z.array(z.string()),
  constraints:      z.array(z.string()),
});

export const CodeGeneratorInputSchema = z.object({
  component_name:     z.string(),
  component_type:     ComponentTypeSchema,
  business_context:   z.string(),
  constraints:        z.array(z.string()),
  /** specified_states + missing_states, pre-merged by the mapper */
  all_states:         z.array(z.string()),
  accessibility_gaps: z.array(z.string()),
  responsive_gaps:    z.array(z.string()),
  recommendations:    z.array(z.string()),
  /** Tokens the code generator must not emit (fed back from failed validation runs) */
  banned_tokens:      z.array(z.string()),
});

export const ValidatorInputSchema = z.object({
  generated_files:     z.array(z.object({ filename: z.string(), content: z.string() })),
  /** specified_states + missing_states, pre-merged by the mapper */
  all_expected_states: z.array(z.string()),
  accessibility_gaps:  z.array(z.string()),
});

// ── Stage 0: Figma ────────────────────────────────────────────────────────────

export const FigmaOutputSchema = z.object({
  base64:        z.string().describe('Base64-encoded PNG of the Figma node at 2× scale'),
  mimeType:      z.literal('image/png'),
  layoutContext: z.string().describe('Token-mapped recursive layout tree; empty string when unavailable'),
});

// ── Stage 1: Parser ───────────────────────────────────────────────────────────

export const ParserOutputSchema = z.object({
  component: z.object({
    name: z.string().describe('PascalCase component name, e.g. PaymentCard'),
    type: ComponentTypeSchema,
    business_context: z.string().describe('Domain context and purpose'),
  }),
  extraction: z.object({
    specified_states: z.array(z.string()).describe('States explicitly mentioned in the description'),
    tokens_referenced: z.array(z.string()).describe('Design token CSS variable names that apply'),
    constraints: z.array(z.string()).describe('Explicit requirements, limits, or rules from the description'),
  }),
});

// ── Stage 2: Gap Analyst ─────────────────────────────────────────────────────

export const GapAnalysisOutputSchema = z.object({
  gap_analysis: z.object({
    missing_states: z.array(z.string()).describe('States not mentioned that must be handled'),
    accessibility_gaps: z.array(z.string()).describe('WCAG 2.1 AA issues or missing attributes'),
    responsive_gaps: z.array(z.string()).describe('Missing responsive/breakpoint considerations'),
    recommendations: z.array(z.string()).describe('Actionable improvement suggestions'),
  }),
});

// ── Stage 3: Code Generator ───────────────────────────────────────────────────

export const GeneratedFileSchema = z.object({
  filename: z.string(),
  content: z.string(),
});

export const CodeGenerationOutputSchema = z.object({
  generated_code: z.object({
    framework: z.literal('React'),
    files: z.array(GeneratedFileSchema).min(1),
    states_covered: z.array(z.string()),
    tokens_used: z.array(z.string()).describe('CSS variable names actually used in generated code'),
  }),
});

// ── Stage 4: Validator ───────────────────────────────────────────────────────

export const ValidationOutputSchema = z.object({
  validation: z.object({
    token_compliance: z.boolean(),
    states_coverage: z.string().describe('e.g. "5/5" or "4/6"'),
    accessibility_score: z.string().describe('e.g. "AA-compliant", "AA-partial", "A-partial"'),
    issues_found: z.array(z.string()),
    hallucinations_caught: z.array(z.string()).describe('Invalid tokens or API references detected'),
  }),
});

// ── Full pipeline output ─────────────────────────────────────────────────────

export const PipelineOutputSchema = ParserOutputSchema
  .merge(GapAnalysisOutputSchema)
  .merge(CodeGenerationOutputSchema)
  .merge(ValidationOutputSchema);

// ── Types ────────────────────────────────────────────────────────────────────

export type ComponentType        = z.infer<typeof ComponentTypeSchema>;
export type FigmaInput           = z.infer<typeof FigmaInputSchema>;
export type FigmaOutput          = z.infer<typeof FigmaOutputSchema>;
export type ParserInput          = z.infer<typeof ParserInputSchema>;
export type GapAnalystInput      = z.infer<typeof GapAnalystInputSchema>;
export type CodeGeneratorInput   = z.infer<typeof CodeGeneratorInputSchema>;
export type ValidatorInput       = z.infer<typeof ValidatorInputSchema>;
export type ParserOutput         = z.infer<typeof ParserOutputSchema>;
export type GapAnalysisOutput    = z.infer<typeof GapAnalysisOutputSchema>;
export type CodeGenerationOutput = z.infer<typeof CodeGenerationOutputSchema>;
export type ValidationOutput     = z.infer<typeof ValidationOutputSchema>;
export type PipelineOutput       = z.infer<typeof PipelineOutputSchema>;
export type GeneratedFile        = z.infer<typeof GeneratedFileSchema>;

// ── Zod → JSON Schema helper (for Claude tool input_schema) ─────────────────

/**
 * Converts a Zod object schema to a plain JSON Schema object compatible with
 * the Anthropic tool `input_schema` format.  Only handles the shape of schemas
 * used in this project — not a general-purpose converter.
 */
export function zodToJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  return buildSchema(schema);
}

function buildSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  if (schema instanceof z.ZodObject) {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [key, value] of Object.entries(schema.shape as Record<string, z.ZodTypeAny>)) {
      properties[key] = buildSchema(value);
      if (!(value instanceof z.ZodOptional)) required.push(key);
    }
    const result: Record<string, unknown> = { type: 'object', properties };
    if (required.length) result.required = required;
    return result;
  }

  if (schema instanceof z.ZodArray) {
    return { type: 'array', items: buildSchema(schema.element) };
  }

  if (schema instanceof z.ZodString) {
    const out: Record<string, unknown> = { type: 'string' };
    if ((schema as z.ZodString)._def.description) {
      out.description = (schema as z.ZodString)._def.description;
    }
    return out;
  }

  if (schema instanceof z.ZodBoolean) return { type: 'boolean' };
  if (schema instanceof z.ZodNumber)  return { type: 'number' };

  if (schema instanceof z.ZodEnum) {
    return { type: 'string', enum: (schema as z.ZodEnum<[string, ...string[]]>).options };
  }

  if (schema instanceof z.ZodLiteral) {
    return { type: typeof (schema as z.ZodLiteral<unknown>).value, enum: [(schema as z.ZodLiteral<unknown>).value] };
  }

  if (schema instanceof z.ZodOptional) {
    return buildSchema((schema as z.ZodOptional<z.ZodTypeAny>).unwrap());
  }

  return { type: 'string' };
}
