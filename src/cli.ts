#!/usr/bin/env node
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { ZodError } from 'zod';
import { runPipeline } from './pipeline/orchestrator';
import type { StageId } from './pipeline/orchestrator';
import type { PipelineOutput } from './utils/schemas';

const STAGE_LABELS: Record<StageId, string> = {
  figma:           'Figma',
  parser:          'Stage 1 › Parser',
  gap_analysis:    'Stage 2 › Gap Analyst',
  code_generation: 'Stage 3 › Code Generator',
  validation:      'Stage 4 › Validator',
  done:            'Done',
};

const STAGE_COLORS: Record<StageId, chalk.Chalk> = {
  figma:           chalk.cyan,
  parser:          chalk.blue,
  gap_analysis:    chalk.yellow,
  code_generation: chalk.magenta,
  validation:      chalk.green,
  done:            chalk.greenBright,
};

const program = new Command();

program
  .name('figma-to-component-gen')
  .description('Multi-agent pipeline: UI description → React component')
  .version('1.0.0');

program
  .command('generate', { isDefault: true })
  .description('Run the full pipeline for a component description')
  .argument('[description]', 'Component description (or use --input)')
  .option('-i, --input <file>',       'Read description from a text file')
  .option('-o, --output <file>',      'Write JSON output to a file (default: stdout)')
  .requiredOption('-f, --figma-url <url>', 'Figma component URL (required — must include a node-id)')
  .option('--pretty',                      'Pretty-print JSON output', false)
  .option('--files-dir <dir>',        'Extract generated files into a directory')
  .action(async (descriptionArg: string | undefined, opts: {
    input?:   string;
    output?:  string;
    figmaUrl: string;
    pretty:   boolean;
    filesDir?: string;
  }) => {
    // ── Resolve description ──────────────────────────────────────────────────
    let description = descriptionArg ?? '';

    if (opts.input) {
      if (!fs.existsSync(opts.input)) {
        console.error(chalk.red(`Input file not found: ${opts.input}`));
        process.exit(1);
      }
      description = fs.readFileSync(opts.input, 'utf-8').trim();
    }

    if (!description) {
      console.error(chalk.red('Provide a description as an argument or via --input <file>'));
      process.exit(1);
    }

    // ── Run pipeline ─────────────────────────────────────────────────────────
    console.log(chalk.bold('\nfigma-to-component-gen\n'));

    const spinner = ora({ text: 'Starting pipeline…', color: 'cyan' }).start();
    let result: PipelineOutput;

    try {
      result = await runPipeline(
        { description, figmaUrl: opts.figmaUrl },
        (event) => {
          const label = STAGE_LABELS[event.stage];
          const color = STAGE_COLORS[event.stage];
          spinner.text = color(`${label}: ${event.message}`);
          if (event.stage === 'done') spinner.succeed(color('Pipeline complete!'));
        },
      );
    } catch (err) {
      spinner.fail(chalk.red('Pipeline failed'));
      printError(err);
      process.exit(1);
    }

    // ── Print summary ────────────────────────────────────────────────────────
    const v = result.validation;
    console.log(`
${chalk.bold('── Summary ──────────────────────────────────────────')}
  Component:        ${chalk.cyan(result.component.name)} (${result.component.type})
  States coverage:  ${v.states_coverage}
  Token compliance: ${v.token_compliance ? chalk.green('PASS') : chalk.red('FAIL')}
  A11y score:       ${chalk.yellow(v.accessibility_score)}
  Issues found:     ${v.issues_found.length}
  Hallucinations:   ${v.hallucinations_caught.length}
  Files generated:  ${result.generated_code.files.map((f: { filename: string }) => f.filename).join(', ')}
${chalk.bold('────────────────────────────────────────────────────')}
`);

    // ── JSON output ──────────────────────────────────────────────────────────
    const json = opts.pretty
      ? JSON.stringify(result, null, 2)
      : JSON.stringify(result);

    if (opts.output) {
      fs.writeFileSync(opts.output, json, 'utf-8');
      console.log(chalk.green(`JSON output written to ${opts.output}`));
    } else if (!opts.filesDir) {
      process.stdout.write(json + '\n');
    }

    // ── Extract files ────────────────────────────────────────────────────────
    if (opts.filesDir) {
      fs.mkdirSync(opts.filesDir, { recursive: true });

      for (const file of result.generated_code.files) {
        const dest = path.join(opts.filesDir, file.filename);
        fs.writeFileSync(dest, file.content, 'utf-8');
        console.log(chalk.green(`  ✓ ${dest}`));
      }

      const pipelineOutputDest = path.join(opts.filesDir, 'pipeline-output.json');
      fs.writeFileSync(pipelineOutputDest, json, 'utf-8');
      console.log(chalk.dim(`  ✓ ${pipelineOutputDest}`));
      console.log();
    }
  });

program.parse(process.argv);

// ── Error formatting ──────────────────────────────────────────────────────────

function printError(err: unknown): void {
  const hr = chalk.dim('─'.repeat(56));

  // Unwrap pipeline-stage wrapper errors to expose the real cause
  const root = err instanceof Error && err.cause instanceof Error ? err.cause : err;

  // Stage context from the wrapper message (e.g. 'Pipeline failed at stage "code_generation"')
  const stageMatch = err instanceof Error
    ? err.message.match(/stage "([^"]+)"/)
    : null;
  if (stageMatch) {
    console.error(chalk.red(`\nFailed at stage: ${chalk.bold(stageMatch[1])}`));
  }

  // Zod schema validation failure → show each field path + message
  if (root instanceof ZodError) {
    console.error(chalk.red('\nSchema validation error — Claude returned unexpected output:\n'));
    for (const issue of root.errors) {
      const p = issue.path.length ? chalk.yellow(issue.path.join(' › ')) + '  ' : '';
      const got = issue.code === 'invalid_type' ? issue.received : undefined;
      console.error(`  ${p}${chalk.red(issue.message)}${got !== undefined ? chalk.dim(`  (got: ${got})`) : ''}`);
    }
    console.error(chalk.dim('\nThis usually means the LLM response was truncated.'));
    console.error(chalk.dim('→ Try increasing ANTHROPIC_MAX_TOKENS_CODE_GEN in .env (current default: 16384).'));
    console.error(chalk.dim('→ Run with DEBUG=1 to see the raw tool input returned by Claude.\n'));
    return;
  }

  // Anthropic API errors — show status + type
  if (root instanceof Error && 'status' in root) {
    const apiErr = root as Error & { status: number; error?: unknown };
    console.error(chalk.red(`\nAnthropic API error (HTTP ${apiErr.status}):`));
    console.error(`  ${chalk.red(root.message)}`);
    if (apiErr.status === 401) {
      console.error(chalk.dim('→ Check ANTHROPIC_API_KEY in .env.'));
    } else if (apiErr.status === 429) {
      console.error(chalk.dim('→ Rate limit hit. The pipeline will retry automatically, but you may need to wait.'));
    } else if (apiErr.status >= 500) {
      console.error(chalk.dim('→ Anthropic server error. Retrying automatically.'));
    }
    return;
  }

  // Generic error
  console.error(hr);
  console.error(chalk.red(root instanceof Error ? root.message : String(root)));
  if (process.env.DEBUG && root instanceof Error && root.stack) {
    console.error(chalk.dim(root.stack));
  } else if (!(root instanceof Error)) {
    console.error(chalk.dim('Run with DEBUG=1 for more detail.'));
  }
  console.error(hr);
}
