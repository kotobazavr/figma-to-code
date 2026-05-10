/**
 * Pipeline mappers
 *
 * Each mapper assembles a dedicated agent input type from the accumulated
 * pipeline context.  No agent file imports another agent's output type —
 * all cross-stage data assembly lives here.
 */

import type {
  FigmaOutput,
  ParserInput,
  ParserOutput,
  GapAnalysisOutput,
  CodeGenerationOutput,
  GapAnalystInput,
  CodeGeneratorInput,
  ValidatorInput,
} from '../utils/schemas';

export function toParserInput(
  description:  string,
  figmaOutput:  FigmaOutput,
): ParserInput {
  return {
    description:   figmaOutput.layoutContext
      ? `${description}${figmaOutput.layoutContext}`
      : description,
    imageBase64:   figmaOutput.base64,
    imageMimeType: figmaOutput.mimeType,
  };
}

export function toGapAnalystInput(parser: ParserOutput): GapAnalystInput {
  return {
    component_name:   parser.component.name,
    component_type:   parser.component.type,
    business_context: parser.component.business_context,
    specified_states: parser.extraction.specified_states,
    constraints:      parser.extraction.constraints,
  };
}

export function toCodeGeneratorInput(
  parser:      ParserOutput,
  gap:         GapAnalysisOutput,
  bannedTokens: string[],
): CodeGeneratorInput {
  return {
    component_name:     parser.component.name,
    component_type:     parser.component.type,
    business_context:   parser.component.business_context,
    constraints:        parser.extraction.constraints,
    all_states:         [
      ...parser.extraction.specified_states,
      ...gap.gap_analysis.missing_states,
    ],
    accessibility_gaps: gap.gap_analysis.accessibility_gaps,
    responsive_gaps:    gap.gap_analysis.responsive_gaps,
    recommendations:    gap.gap_analysis.recommendations,
    banned_tokens:      bannedTokens,
  };
}

export function toValidatorInput(
  parser: ParserOutput,
  gap:    GapAnalysisOutput,
  code:   CodeGenerationOutput,
): ValidatorInput {
  return {
    generated_files:     code.generated_code.files,
    all_expected_states: [
      ...parser.extraction.specified_states,
      ...gap.gap_analysis.missing_states,
    ],
    accessibility_gaps:  gap.gap_analysis.accessibility_gaps,
  };
}
