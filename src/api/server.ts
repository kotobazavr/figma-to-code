import 'dotenv/config';
import Fastify from 'fastify';
import { runPipeline } from '../pipeline/orchestrator';
import { TOKENS } from '../design-system/tokens';
import { KNOWN_COMPONENTS } from '../design-system/components';

const app = Fastify({ logger: true });
const PORT = parseInt(process.env.PORT ?? '3000', 10);

// ── Routes ────────────────────────────────────────────────────────────────────

app.get('/health', async () => ({
  status:    'ok',
  model:     process.env.ANTHROPIC_MODEL ?? 'claude-opus-4-5',
  timestamp: new Date().toISOString(),
}));

app.get('/tokens', async () => ({ tokens: TOKENS }));

app.get('/design-system/components', async () => ({ components: KNOWN_COMPONENTS }));

interface GenerateBody {
  description: string;
  figma_url:   string;
}

app.post<{ Body: GenerateBody }>('/generate', {
  schema: {
    body: {
      type: 'object',
      required: ['description', 'figma_url'],
      properties: {
        description: { type: 'string', minLength: 10 },
        figma_url:   { type: 'string', minLength: 1 },
      },
    },
  },
}, async (request, reply) => {
  const { description, figma_url } = request.body;

  const progressLog: string[] = [];

  try {
    const result = await runPipeline(
      { description, figmaUrl: figma_url },
      (event) => {
        const msg = `[${event.stage}] ${event.message}`;
        progressLog.push(msg);
        app.log.info(msg);
      },
    );

    return reply.send({ ...result, _progress: progressLog });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    app.log.error(message);
    return reply.status(500).send({ error: message, _progress: progressLog });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen({ port: PORT, host: '0.0.0.0' }, (err) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  console.log(`\nfigma-to-component-gen API running on http://localhost:${PORT}`);
  console.log('  POST /generate            — run full pipeline');
  console.log('  GET  /health              — service health');
  console.log('  GET  /tokens              — design token registry');
  console.log('  GET  /design-system/components — known component catalogue\n');
});
