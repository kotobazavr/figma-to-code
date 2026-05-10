/**
 * Lightweight structured logger.
 *
 * - Always emits WARN and ERROR to stderr.
 * - Emits INFO and DEBUG only when DEBUG env var is set.
 * - All messages are prefixed with a timestamp and a bracketed stage label.
 *
 * Usage:
 *   import { logger } from './logger';
 *   const log = logger('llm');
 *   log.info('Calling Claude', { model, maxTokens });
 *   log.warn('Response truncated — increase ANTHROPIC_MAX_TOKENS_CODE_GEN');
 *   log.error('Zod parse failed', err);
 *
 * Set DEBUG=1 (or DEBUG=*) in your environment to see debug + info output.
 */

const DEBUG_ENABLED = Boolean(process.env.DEBUG);

function ts(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 23);
}

function fmt(level: string, stage: string, msg: string): string {
  return `${ts()}  ${level.padEnd(5)}  [${stage}]  ${msg}`;
}

function serialize(meta: unknown): string {
  if (meta === undefined) return '';
  if (meta instanceof Error) {
    return `\n    ${meta.name}: ${meta.message}${meta.stack ? '\n' + indent(meta.stack, 4) : ''}`;
  }
  try {
    return '\n    ' + JSON.stringify(meta, null, 2).replace(/\n/g, '\n    ');
  } catch {
    return String(meta);
  }
}

function indent(s: string, n: number): string {
  const pad = ' '.repeat(n);
  return s.split('\n').map((l) => pad + l).join('\n');
}

export interface Logger {
  debug(msg: string, meta?: unknown): void;
  info(msg: string, meta?: unknown): void;
  warn(msg: string, meta?: unknown): void;
  error(msg: string, meta?: unknown): void;
}

export function logger(stage: string): Logger {
  return {
    debug(msg, meta?) {
      if (!DEBUG_ENABLED) return;
      process.stderr.write(fmt('DEBUG', stage, msg) + serialize(meta) + '\n');
    },
    info(msg, meta?) {
      if (!DEBUG_ENABLED) return;
      process.stderr.write(fmt('INFO ', stage, msg) + serialize(meta) + '\n');
    },
    warn(msg, meta?) {
      process.stderr.write(fmt('WARN ', stage, msg) + serialize(meta) + '\n');
    },
    error(msg, meta?) {
      process.stderr.write(fmt('ERROR', stage, msg) + serialize(meta) + '\n');
    },
  };
}
