---
name: run-sample
description: Build the project and run the sample CreditCardForm generation end-to-end. Use when the user asks to "run the sample", "test the pipeline", "generate the credit card example", "run sample generation", or wants to see the full pipeline in action.
---

# Run Sample Generation

Builds the project and runs the built-in CreditCardForm sample through the full 5-stage pipeline.

## Prerequisites

`.env` must contain both keys:

```
ANTHROPIC_API_KEY=sk-ant-...
FIGMA_ACCESS_TOKEN=figd_...
```

If either is missing, tell the user and stop.

## Steps

Run these three commands sequentially:

```bash
npm install
npm run build
npm run generate:credit-card
```

`install` ensures all dependencies are present.
`build` catches TypeScript errors before the pipeline starts.
`generate:credit-card` runs the full pipeline and writes output to `./sample/CreditCardForm-generated/`.

## Output

On success, four files are written:

```
sample/CreditCardForm-generated/
  CreditCardForm.tsx
  CreditCardForm.module.css
  CreditCardForm.types.ts
  pipeline-output.json
```

Point the user to `pipeline-output.json` for the full structured result and `validation.hallucinations_caught` to see if any re-generation was triggered.
