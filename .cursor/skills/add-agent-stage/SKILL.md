---
name: add-agent-stage
description: Add a new agent stage to the figma-to-component-gen pipeline. Use when the user wants to insert a new processing step (e.g. localisation check, security review, Storybook generation) between or after existing agents.
---

# Add an Agent Stage

## Step 1 — Create the agent file

Create `src/agents/<name>.agent.ts` following the established pattern.
The concrete class is **private** — only the singleton instance is exported.

```typescript
/**
 * Stage N — <Name> Agent
 * <one-line description of what this stage does>
 */

import { callWithTool }          from '../utils/llm';
import { PipelineStage, type ProgressCallback } from '../pipeline/pipeline-stage';
import { stageSuccess, type StageOutput } from '../utils/stage';
import {
  MyOutputSchema, zodToJsonSchema,
  type MyInput, type MyOutput,
} from '../utils/schemas';

const SYSTEM_PROMPT = `You are a …
Your role is the <NAME> stage of a design-to-code pipeline.
…`;

const TOOL_NAME = 'my_tool_name';  // snake_case, unique across all agents

class MyStageImpl extends PipelineStage<MyInput, MyOutput> {
  readonly id = 'my_stage' as const;

  constructor() { super('my_stage'); }

  protected startMessage(_input: MyInput): string {
    return 'Running my stage…';
  }

  protected doneMessage(result: MyOutput): string {
    return `Done: ${result.my_stage.field_one.length} items`;
  }

  protected async execute(input: MyInput): Promise<StageOutput<MyOutput>> {
    const rawOutput = await callWithTool<MyOutput>({
      systemPrompt: SYSTEM_PROMPT,
      userMessage:  buildUserMessage(input),
      tool: {
        name:        TOOL_NAME,
        description: 'Output the structured result',
        input_schema: {
          type: 'object',
          ...zodToJsonSchema(MyOutputSchema),
        } as { type: 'object'; properties: Record<string, unknown>; required?: string[] },
      },
    });
    return stageSuccess(MyOutputSchema.parse(rawOutput));
  }
}

export const runMyAgent = new MyStageImpl();

export type { ProgressCallback };

function buildUserMessage(input: MyInput): string {
  return `Analyse the following and …\n\n${JSON.stringify(input, null, 2)}`;
}
```

> **Non-LLM stages** (e.g. the Figma fetch in `figma.agent.ts`) follow the same
> `PipelineStage` structure but call an API / run static analysis in `execute()`
> instead of `callWithTool`. The base class still provides progress, logging, and
> error wrapping for free.

## Step 2 — Add Zod schemas to `src/utils/schemas.ts`

Add a dedicated input schema **and** output schema. All stage I/O types live here.

```typescript
export const MyInputSchema = z.object({
  // fields assembled by the mapper from previous stage outputs
  component_name: z.string(),
});

export const MyOutputSchema = z.object({
  my_stage: z.object({
    field_one: z.array(z.string()),
    field_two: z.boolean(),
  }),
});

export type MyInput  = z.infer<typeof MyInputSchema>;
export type MyOutput = z.infer<typeof MyOutputSchema>;
```

If the output should appear in the final `PipelineOutput`, also extend `PipelineOutputSchema`:

```typescript
export const PipelineOutputSchema = ParserOutputSchema
  .merge(GapAnalysisOutputSchema)
  .merge(CodeGenerationOutputSchema)
  .merge(ValidationOutputSchema)
  .merge(MyOutputSchema);          // ← add here
```

> Internal-only stages (like Figma) whose output is just pipeline plumbing do **not**
> need to be merged into `PipelineOutputSchema`.

## Step 3 — Add a mapper to `src/pipeline/mappers.ts`

Every stage input is assembled from previous outputs in a mapper function here.
Agents never import another stage's output type directly.

```typescript
export function toMyInput(
  parser: ParserOutput,
  gap:    GapAnalysisOutput,
): MyInput {
  return {
    component_name: parser.component.name,
    // … assemble from previous outputs
  };
}
```

## Step 4 — Wire into the orchestrator

In `src/pipeline/orchestrator.ts`:

1. Import the new agent singleton.
2. Add a mapper call + `.run()` call in the correct sequence.
3. If the output is part of `PipelineOutput`, merge it into the return value.

```typescript
import { runMyAgent } from '../agents/my.agent';
import { toMyInput }  from './mappers';

// In runPipeline():
const myInput  = toMyInput(parserOutput, gapOutput);
const myOutput = (await runMyAgent.run(myInput, onProgress)).result;

// In the return (only if merged into PipelineOutputSchema):
return { …parserOutput, …gapOutput, …codeOutput, …validationOutput, …myOutput };
```

## Step 5 — Add the StageId

`StageId` lives in `src/pipeline/pipeline-stage.ts`:

```typescript
export type StageId =
  | 'figma'
  | 'parser'
  | 'gap_analysis'
  | 'code_generation'
  | 'validation'
  | 'my_stage'       // ← add here
  | 'done';
```

## Step 6 — Update CLI progress labels

In `src/cli.ts`, add the new stage to `STAGE_LABELS` and `STAGE_COLORS`:

```typescript
const STAGE_LABELS: Record<StageId, string> = {
  // … existing entries …
  my_stage: 'Stage N › My Stage',
};
```

## Step 7 — Verify

```bash
npm run build    # zero TypeScript errors
npm test         # all tests pass
```

## Checklist

- [ ] Agent file in `src/agents/` with **singleton instance** exported (`export const run*Agent = new *StageImpl()`)
- [ ] Input + output Zod schemas added to `src/utils/schemas.ts`
- [ ] `PipelineOutputSchema` extended (only if output is part of final result)
- [ ] Mapper added to `src/pipeline/mappers.ts`
- [ ] `StageId` union updated in `src/pipeline/pipeline-stage.ts`
- [ ] Agent wired into `runPipeline()` via mapper + `.run()`
- [ ] Progress labels updated in `src/cli.ts`
- [ ] Tests added in `tests/agents/<name>.test.ts`
- [ ] `npm run build && npm test` passes
