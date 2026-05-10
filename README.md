# Notes from Sergei

## Configuration

Copy `.env.example` to `.env` and fill in your API keys.

Keeping secrets in `.env` is preferable to a checked-in config file (e.g. `config.json`) for a few reasons:

- **Not committed.** `.env` is listed in `.gitignore`, so keys never end up in version control or leak through a public repository.
- **Environment-specific.** Each developer or deployment target (local, staging, production) has its own `.env` with its own credentials — no need to branch or comment out values.
- **No code changes to rotate a key.** Updating a secret is a file edit, not a code change, so it does not require a rebuild or a new commit.
- **Industry convention.** The [12-factor app](https://12factor.net/config) methodology recommends storing config in the environment. 

## Quick start

Once configured, ask the agent to use the **/run-sample** skill. It will build the project and run it against the sample CreditCardForm Figma design:

[CreditCardForm on Figma](https://www.figma.com/design/4c71qW0IM8CWfRM5BaE0cr/CreditCardForm?node-id=0-2&t=bZ0i7mz5Vm10bRZT-0)

## Architecture notes

The entry point is `orchestrator.ts`. I chose not to use a third-party orchestration framework — it would be overhead for a pipeline this focused.

The orchestrator uses the **Pipeline pattern** to run stages in sequence and **mappers** to assemble typed inputs for each stage. Stages use the **Template Method pattern** — they all implement the same `PipelineStage` abstraction, keeping them isolated and decoupled from each other.

This makes the project extensible: to add, update, or replace a step, just implement `PipelineStage`.

---

# figma-to-component-gen

A multi-agent CLI + HTTP API that transforms a UI component description (text + required Figma link) into production-ready React + TypeScript components — complete with all states, accessibility attributes, and design token compliance.

---

## Architecture

```
Input (text + Figma URL)
      │
      ▼
┌─────────────────┐
│  Stage 0        │  Figma Agent (non-LLM)
│  Design Fetch   │  Fetches: PNG image at 2×, token-mapped layout tree
└────────┬────────┘
         │ FigmaOutput
         ▼
┌─────────────────┐
│  Stage 1        │  Parser Agent
│  Extraction     │  Extracts: component type, states, tokens, constraints
└────────┬────────┘
         │ ParserOutput (JSON)
         ▼
┌─────────────────┐
│  Stage 2        │  Gap Analyst Agent
│  Gap Analysis   │  Finds: missing states, a11y gaps, responsive gaps
└────────┬────────┘
         │ GapAnalysisOutput (JSON)
         ▼
┌─────────────────┐
│  Stage 3        │  Code Generator Agent
│  Code Gen       │  Generates: .tsx + .module.css + .types.ts
└────────┬────────┘
         │ CodeGenerationOutput (JSON)
         ▼
┌─────────────────┐
│  Stage 4        │  Validator Agent (static + LLM)
│  Validation     │  Checks: tokens, states, a11y, hallucinations
└────────┬────────┘
         │ if hallucinations → re-run Stage 3 (max 2×)
         ▼
    Final JSON output
```

Each agent is an independent module with:
- A dedicated system prompt with injected design-system context
- Claude `tool_use` for guaranteed structured JSON output
- Zod schema validation on every response
- Up to 3 retries with targeted re-prompting on failure

---

## AI Usage

| Where | What |
|---|---|
| Stages 1–4 | Claude (`claude-opus-4-5`) via Anthropic SDK |
| Stage 0 | Figma REST API — no LLM involved |
| Structured output | `tool_use` with `tool_choice: { type: "tool" }` — eliminates JSON parsing failures |
| Hallucination guard | Static regex cross-references code against token registry; LLM re-generation triggered if unknowns found |
| Accessibility check | Claude reviews ARIA usage, keyboard navigation correctness, focus management |

**What worked well:** Forcing tool_use makes Claude produce perfectly-shaped JSON every time — no markdown fences or prose mixed in. Injecting the full token registry (80 tokens) into the system prompt strongly guides token selection.

**Known limitations:** Very long component descriptions may require chunking. The static state-coverage check uses keyword matching, which can miss non-obvious state variable names.

---

## Setup

```bash
cd figma-to-component-gen
npm install

# Copy and fill in API keys
cp .env.example .env
```

Edit `.env`:

```env
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-opus-4-5
FIGMA_ACCESS_TOKEN=figd_...   # required
```

---

## CLI Usage

`--figma-url` is **required** and must point to a specific node (include `?node-id=…`).

```bash
# Description + Figma URL
npm run dev generate "Payment card component." \
  --figma-url "https://www.figma.com/design/<key>/Name?node-id=1-2" \
  --pretty --files-dir ./output/PaymentCard

# From a file
npm run dev generate \
  --input description.txt \
  --figma-url "https://www.figma.com/design/<key>/Name?node-id=1-2" \
  --pretty --files-dir ./output/PaymentCard

# After build
npm run build
npx figma-to-component-gen generate "Transaction table..." \
  --figma-url "..." --pretty
```

### CLI Options

| Option | Description |
|---|---|
| `[description]` | Component description (positional) |
| `-i, --input <file>` | Read description from a text file |
| `-o, --output <file>` | Write JSON result to a file (default: `<files-dir>/pipeline-output.json`) |
| `-f, --figma-url <url>` | Figma component URL with `node-id` **(required)** |
| `--pretty` | Pretty-print JSON output |
| `--files-dir <dir>` | Extract generated files to directory |

---

## HTTP API Usage

```bash
npm run api:dev
```

### Endpoints

#### `POST /generate`

```bash
curl -X POST http://localhost:3000/generate \
  -H "Content-Type: application/json" \
  -d '{
    "description": "Payment card component showing masked card number, expiry, cardholder name, card brand icon.",
    "figma_url": "https://www.figma.com/design/<key>/Name?node-id=1-2"
  }'
```

Body schema:
```json
{
  "description": "string (required, min 10 chars)",
  "figma_url":   "string (required)"
}
```

#### `GET /health`
Returns service status and active model.

#### `GET /tokens`
Returns the full design token registry.

#### `GET /design-system/components`
Returns the known component catalogue.

---

## Output Schema

```json
{
  "component": {
    "name": "PaymentCard",
    "type": "card",
    "business_context": "..."
  },
  "extraction": {
    "specified_states": ["default", "selected"],
    "tokens_referenced": ["--color-primary-500", "--radius-lg"],
    "constraints": ["masked card number", "3 brand icons"]
  },
  "gap_analysis": {
    "missing_states": ["loading", "error", "disabled"],
    "accessibility_gaps": ["missing aria-label on delete button"],
    "responsive_gaps": ["no mobile layout defined"],
    "recommendations": ["announce selection state to screen readers"]
  },
  "generated_code": {
    "framework": "React",
    "files": [
      { "filename": "PaymentCard.tsx", "content": "..." },
      { "filename": "PaymentCard.module.css", "content": "..." },
      { "filename": "PaymentCard.types.ts", "content": "..." }
    ],
    "states_covered": ["default", "selected", "loading", "error", "disabled"],
    "tokens_used": ["--color-primary-500", "--radius-lg", "--spacing-4"]
  },
  "validation": {
    "token_compliance": true,
    "states_coverage": "5/5",
    "accessibility_score": "AA-compliant",
    "issues_found": [],
    "hallucinations_caught": []
  }
}
```

---

## Example Inputs

```bash
# PaymentCard
npm run dev generate "Payment card component. Shows card number (masked: **** **** **** 1234), expiry date, cardholder name, card brand icon (Visa/Mastercard/Amex). Used in merchant dashboard to display saved payment methods. User can select a card or delete it." \
  --figma-url "..." --pretty --files-dir ./output/PaymentCard

# TransactionTable
npm run dev generate "Transaction table with columns: date, amount, status, merchant name, payment method. Supports sorting by any column and pagination (25/50/100 per page). Status values: pending, completed, failed, refunded. Each status has a colored badge. Row click opens transaction details." \
  --figma-url "..." --pretty --files-dir ./output/TransactionTable

# KYC Wizard
npm run dev generate "KYC verification wizard. 3 steps: personal info, document upload, selfie. Step indicator at the top. Back/Next navigation. Document upload supports drag-and-drop and file picker (PDF, JPG, PNG, max 10MB). Final step shows verification status: pending review, approved, rejected." \
  --figma-url "..." --pretty --files-dir ./output/KycWizard
```

---

## Project Structure

```
src/
├── agents/
│   ├── figma.agent.ts           # Stage 0: Figma fetch (non-LLM)
│   ├── parser.agent.ts          # Stage 1: extraction
│   ├── gap-analyst.agent.ts     # Stage 2: gap analysis
│   ├── code-generator.agent.ts  # Stage 3: code generation
│   └── validator.agent.ts       # Stage 4: static + LLM validation
├── pipeline/
│   ├── orchestrator.ts          # wires all 5 stages, handles re-gen loop
│   └── mappers.ts               # assembles per-stage typed inputs
├── design-system/
│   ├── tokens.ts                # 80-token fintech design registry
│   └── components.ts            # known component catalogue
├── utils/
│   ├── llm.ts                   # Anthropic client + retry logic
│   ├── schemas.ts               # Zod schemas + JSON Schema converter
│   └── figma.ts                 # Figma REST API: PNG export + layout tree
├── api/
│   └── server.ts                # Fastify HTTP API
└── cli.ts                       # Commander CLI
```
