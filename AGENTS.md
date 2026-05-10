# AGENTS.md — figma-to-component-gen

AI agent context file. Read this before modifying any source file.

---

## What this project does

`figma-to-component-gen` is a multi-agent CLI + HTTP API that converts a UI component
description (text + required Figma link) into production-ready React + TypeScript
component files.

It runs a 5-stage pipeline. Stage 0 is a non-LLM Figma fetch; Stages 1–4 are independent
Claude agents with structured JSON I/O enforced via Anthropic `tool_use`.

---

## Repository layout

```
src/
├── agents/                      ← one file per pipeline stage
│   ├── figma.agent.ts           Stage 0: fetch Figma PNG + layout tree (non-LLM)
│   ├── parser.agent.ts          Stage 1: extract metadata from description + image
│   ├── gap-analyst.agent.ts     Stage 2: identify missing states & a11y gaps
│   ├── code-generator.agent.ts  Stage 3: generate .tsx/.module.css/.types.ts
│   └── validator.agent.ts       Stage 4: static token check + LLM semantic review
├── pipeline/
│   ├── orchestrator.ts          wires all 5 stages; drives the re-gen loop
│   ├── pipeline-stage.ts        PipelineStage<I,O> abstract base class + StageId / ProgressCallback
│   └── mappers.ts               assembles per-stage inputs from accumulated outputs
├── design-system/
│   ├── tokens.ts                single source of truth for all CSS variables
│   └── components.ts            catalogue of known DS component APIs
├── utils/
│   ├── stage.ts                 StageOutput<V> envelope + Stage<I,O> callable type + helpers
│   ├── llm.ts                   Anthropic client wrapper (tool_use + retry)
│   ├── schemas.ts               Zod schemas for every stage's input/output
│   └── figma.ts                 Figma REST API: PNG export + recursive layout tree extractor
├── api/
│   └── server.ts                Fastify HTTP server
└── cli.ts                       Commander CLI entry point

tests/
├── utils/          stage.test.ts, schemas.test.ts, figma.test.ts
├── design-system/  tokens.test.ts
├── pipeline/       mappers.test.ts
└── agents/         figma.test.ts, parser.test.ts, gap-analyst.test.ts,
                    code-generator.test.ts, validator.test.ts
```

---

## Stage contract — `PipelineStage<I, O>`

Every pipeline step is a class that extends the abstract base from
`src/pipeline/pipeline-stage.ts`:

```typescript
abstract class PipelineStage<I, O> {
  abstract readonly id: StageId;

  protected abstract execute(input: I): Promise<StageOutput<O>>;
  protected abstract startMessage(input: I): string;
  protected abstract doneMessage(result: O): string;
  protected logResult(_output: StageOutput<O>): Record<string, unknown> { return {}; }

  // Template method — handles onProgress, logging, and error wrapping automatically.
  async run(input: I, onProgress: ProgressCallback): Promise<StageOutput<O>>;
}
```

`StageOutput<V>` (from `src/utils/stage.ts`) is the uniform result envelope:

```typescript
interface StageOutput<V> {
  status:   'success' | 'warning' | 'error';
  result:   V;
  warnings: string[];  // non-fatal issues; orchestrator may act on these
  errors:   string[];  // present when status === 'error'
}
```

Each agent file exports a **singleton instance**, not a function:

```typescript
class ParserStageImpl extends PipelineStage<ParserInput, ParserOutput> { ... }
export const runParserAgent = new ParserStageImpl();
```

Callers invoke it as `runParserAgent.run(input, onProgress)`.

**A stage does not have to be LLM-backed.** A declarative linter, formatter, or static
analysis step satisfies the same contract by implementing `execute()` without calling Claude.

---

## Agent pattern — how every LLM-backed stage is built

Each agent file follows this exact structure:

```
1. SYSTEM_PROMPT constant  — injected design-system context + role + rules
2. TOOL_NAME constant      — name of the Claude tool used for structured output
3. Private class           — extends PipelineStage<Input, Output>
   ├── id                  — StageId literal
   ├── startMessage()      — progress text shown before execute()
   ├── doneMessage()       — progress text shown after execute()
   ├── logResult()         — optional structured fields for the completion log
   └── execute()           — calls callWithTool + Zod.parse, returns stageSuccess()
4. Singleton export        — export const run*Agent = new *StageImpl()
5. buildUserMessage()      — private function that formats the structured user turn
```

The concrete class is **not exported** — only the singleton instance is:

```typescript
class ParserStageImpl extends PipelineStage<ParserInput, ParserOutput> {
  readonly id = 'parser' as const;
  constructor() { super('parser'); }

  protected startMessage(_input: ParserInput)  { return 'Parsing component description…'; }
  protected doneMessage(result: ParserOutput)  { return `Parsed: ${result.component.name}`; }

  protected async execute(input: ParserInput): Promise<StageOutput<ParserOutput>> {
    const rawOutput = await callWithTool<ParserOutput>({ ... });
    return stageSuccess(ParserOutputSchema.parse(rawOutput));
  }
}

export const runParserAgent = new ParserStageImpl();
```

The base class `run()` automatically handles `onProgress` callbacks, structured logging,
and error wrapping — `execute()` only needs to contain the domain logic.

All agents call `callWithTool<T>()` from `src/utils/llm.ts`.
**Never call `client.messages.create` directly in an agent.**

---

## Isolated inputs — every stage gets its own input type

Each agent receives a **dedicated input type** from `src/utils/schemas.ts`, assembled
by a mapper in `src/pipeline/mappers.ts`. Agents never import another stage's output type.

| Stage | Input type | Output type |
|---|---|---|
| Figma | `FigmaInput` | `FigmaOutput` |
| Parser | `ParserInput` | `ParserOutput` |
| Gap Analyst | `GapAnalystInput` | `GapAnalysisOutput` |
| Code Generator | `CodeGeneratorInput` | `CodeGenerationOutput` |
| Validator | `ValidatorInput` | `ValidationOutput` |

The mapper functions (`toParserInput`, `toGapAnalystInput`, `toCodeGeneratorInput`, `toValidatorInput`)
live exclusively in `src/pipeline/mappers.ts`. **All cross-stage data assembly belongs
there — nowhere else.**

---

## Structured output contract

Claude is forced to call a tool on every request:

```typescript
tool_choice: { type: 'tool', name: TOOL_NAME }
```

The `input_schema` for that tool is produced by `zodToJsonSchema()` in `src/utils/schemas.ts`.
Every agent response is immediately validated with `.parse()` — if Zod throws, `callWithTool`
retries (up to 3×) with a targeted error message appended to the system prompt.

---

## Design token rules

- **All** valid CSS variable names live in `src/design-system/tokens.ts` as the `TOKENS` array.
- `TOKEN_NAMES` (a `Set<string>`) is the authoritative list used by the validator.
- The static validator in Stage 4 extracts every `var(--…)` from generated code and
  cross-references against `TOKEN_NAMES`. Any unknown token is a hallucination.
- Hallucinated token names are returned as `StageOutput.warnings` by the validator.
  The orchestrator reads `validationOutput.warnings` directly — no regex parsing needed.
- If hallucinations are found, the orchestrator re-runs Stage 3 with those tokens banned
  (up to 2 re-generation attempts).
- **Never hard-code hex values in generated CSS** — always use `var(--token-name)`.

### Token naming convention

```
--color-{semantic}-{scale}       e.g. --color-primary-500, --color-neutral-200
--color-status-{status}          e.g. --color-status-pending
--color-card-{brand}             e.g. --color-card-visa
--color-kyc-{outcome}            e.g. --color-kyc-approved
--spacing-{step}                 e.g. --spacing-4  (= 16px, 4px grid)
--font-size-{size}               e.g. --font-size-sm
--font-weight-{weight}           e.g. --font-weight-semibold
--radius-{size}                  e.g. --radius-md
--shadow-{size}                  e.g. --shadow-lg
```

---

## Pipeline data flow

```
PipelineInput { description, figmaUrl }
  → runFigmaAgent.run({ figmaUrl }, onProgress)     ← Stage 0 (non-LLM)
      → StageOutput<FigmaOutput>
          .base64        = PNG image at 2× scale
          .layoutContext = token-mapped recursive layout tree

  → toParserInput(description, figmaOutput)         ← mapper
  → runParserAgent.run(ParserInput, onProgress)     ← Stage 1
      → StageOutput<ParserOutput>

  → toGapAnalystInput(parserOutput)                 ← mapper
  → runGapAnalystAgent.run(GapAnalystInput, onProgress)  ← Stage 2
      → StageOutput<GapAnalysisOutput>

  → toCodeGeneratorInput(parser, gap, banned)       ← mapper
  → runCodeGeneratorAgent.run(CodeGeneratorInput, onProgress)  ← Stage 3
      → StageOutput<CodeGenerationOutput>

  → toValidatorInput(parser, gap, code)             ← mapper
  → runValidatorAgent.run(ValidatorInput, onProgress)  ← Stage 4
      → StageOutput<ValidationOutput>
          .warnings = hallucinated token names

  → if warnings.length > 0: re-run Stage 3 + Stage 4 (max 2×)
  → merge all .result fields → PipelineOutput
```

---

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | yes | — | Claude API authentication |
| `ANTHROPIC_MODEL` | no | `claude-opus-4-5` | Model to use |
| `ANTHROPIC_MAX_TOKENS` | no | `8192` | Max tokens per response |
| `ANTHROPIC_MAX_TOKENS_CODE_GEN` | no | `16384` | Higher ceiling for Stage 3 |
| `FIGMA_ACCESS_TOKEN` | yes | — | Figma REST API — PNG export + layout tree (Stage 0) |
| `PORT` | no | `3000` | HTTP API port |

Always loaded via `dotenv/config` at the entry points (`cli.ts`, `api/server.ts`,
`pipeline/orchestrator.ts`).

---

## How to run

```bash
# Development (tsx, no build step)
# --figma-url is required; --files-dir writes component files + pipeline-output.json
npm run dev generate "description text" --figma-url "https://www.figma.com/design/<key>/…?node-id=1-2" --pretty --files-dir ./output/MyComponent

# Tests (no API key required)
npm test
npm run test:watch
npm run test:coverage

# HTTP API
npm run api:dev

# Production
npm run build
node dist/cli.js generate "description text" --figma-url "…"
```

---

## Extending the project

### Add a new design token → see skill `add-design-token`
### Add a new agent stage → see skill `add-agent-stage`
### Run the full pipeline → see skill `run-pipeline`

---

## TypeScript conventions

- **Strict mode** is on — no implicit `any`, no `!` non-null assertions without comment.
- Use `satisfies` or explicit cast for Anthropic SDK types where needed (see `llm.ts`).
- Zod `.parse()` for all external data; never `as SomeType` on LLM output.
- Each agent is a **private class** extending `PipelineStage<I, O>`; only the singleton instance is exported: `export const run*Agent = new *StageImpl()`.
- Agent input/output types come from `src/utils/schemas.ts` — never define them inline.
- Cross-stage data assembly belongs in `src/pipeline/mappers.ts` — never in agent files.

---

## What NOT to do

- Do not add a sixth stage by editing the orchestrator alone — follow the `add-agent-stage` skill.
- Do not hard-code a CSS variable name in any file other than `src/design-system/tokens.ts`.
- Do not call the Anthropic SDK directly from agent files — always go through `callWithTool`.
- Do not add `any` types to agent input/output interfaces.
- Do not import another stage's output type inside an agent file — use mappers.
- Do not add new npm dependencies without updating this file's relevant section.
