import Anthropic from '@anthropic-ai/sdk';
import type { Tool, ImageBlockParam } from '@anthropic-ai/sdk/resources/messages';
import { logger } from './logger';

const log = logger('llm');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL      = process.env.ANTHROPIC_MODEL    ?? 'claude-opus-4-5';
const MAX_TOKENS = parseInt(process.env.ANTHROPIC_MAX_TOKENS ?? '8192', 10);
const MAX_RETRIES = 3;

export interface CallOptions {
  systemPrompt: string;
  userMessage: string;
  /** Optional base-64 encoded image to include in the user message. */
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
  tool: Tool;
  /** Override max retries (default 3). */
  retries?: number;
  /**
   * Override the global MAX_TOKENS ceiling for this call.
   * Use for stages that produce large outputs (e.g. code generation).
   */
  maxTokens?: number;
}

export interface AgentError {
  stage: string;
  attempt: number;
  message: string;
}

/**
 * Calls Claude with a forced tool_use response, extracting the structured JSON
 * from the tool input block.  Retries on network errors, rate limits, or when
 * Claude fails to call the tool.
 */
export async function callWithTool<T>(options: CallOptions): Promise<T> {
  const {
    systemPrompt,
    userMessage,
    tool,
    imageBase64,
    imageMimeType,
    retries = MAX_RETRIES,
    maxTokens = MAX_TOKENS,
  } = options;

  log.info(`Calling Claude`, { model: MODEL, tool: tool.name, maxTokens, retries });

  let lastError: unknown;

  for (let attempt = 1; attempt <= retries; attempt++) {
    if (attempt > 1) {
      log.info(`Retry attempt ${attempt}/${retries}`, { tool: tool.name });
    }

    try {
      const userContent: Anthropic.MessageParam['content'] = imageBase64
        ? [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: imageMimeType ?? 'image/png',
                data: imageBase64,
              },
            } satisfies ImageBlockParam,
            { type: 'text', text: userMessage },
          ]
        : userMessage;

      const retryHint =
        attempt > 1
          ? '\n\nIMPORTANT: You MUST call the provided tool to submit your response — do not output plain text.'
          : '';

      const response = await client.messages.create({
        model: MODEL,
        max_tokens: maxTokens,
        system: systemPrompt + retryHint,
        tools: [tool],
        tool_choice: { type: 'tool', name: tool.name },
        messages: [{ role: 'user', content: userContent }],
      });

      log.debug(`Response received`, {
        stop_reason: response.stop_reason,
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
        content_blocks: response.content.length,
      });

      // Truncated response — the most common cause of empty/partial tool inputs
      if (response.stop_reason === 'max_tokens') {
        log.warn(
          `Response hit the max_tokens limit (${maxTokens}) and was truncated. ` +
          `The tool input may be incomplete or missing. ` +
          `Increase ANTHROPIC_MAX_TOKENS${tool.name === 'generate_component_code' ? '_CODE_GEN' : ''} ` +
          `in .env (current: ${maxTokens}).`,
        );
      }

      const toolBlock = response.content.find((b) => b.type === 'tool_use');
      if (!toolBlock || toolBlock.type !== 'tool_use') {
        const blockTypes = response.content.map((b) => b.type).join(', ');
        log.warn(
          `Claude did not call tool "${tool.name}". ` +
          `Response contained: [${blockTypes}]. stop_reason=${response.stop_reason}`,
        );
        throw new Error(`Claude did not call the required tool "${tool.name}"`);
      }

      log.debug(`Tool input received`, {
        tool: tool.name,
        topLevelKeys: Object.keys(toolBlock.input as object),
      });

      return toolBlock.input as T;
    } catch (err) {
      lastError = err;

      const isRateLimit =
        err instanceof Anthropic.APIError && (err.status === 429 || err.status === 529);
      const isRetryable =
        err instanceof Anthropic.APIError && (err.status >= 500 || isRateLimit);
      const isToolMissing =
        err instanceof Error && err.message.includes('tool');

      if (err instanceof Anthropic.APIError) {
        log.error(
          `Anthropic API error on attempt ${attempt}/${retries}`,
          { status: err.status, type: err.error, message: err.message, tool: tool.name },
        );
      } else if (!isToolMissing) {
        log.error(`Unexpected error on attempt ${attempt}/${retries}`, err);
      }

      if (!isRetryable && !isToolMissing) {
        throw err;
      }

      const delay = isRateLimit ? 30_000 : 1_000 * attempt;
      log.warn(
        `Will retry in ${delay}ms. ` +
        (isRateLimit ? 'Rate limit hit.' : isToolMissing ? 'Tool not called.' : 'Server error.'),
      );
      await sleep(delay);
    }
  }

  log.error(`All ${retries} attempts failed for tool "${tool.name}"`);
  throw lastError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
