import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClawRouterProvider } from '../../providers/clawrouter.js';
import { getProvider } from '../../providers/index.js';
import { AUTH_JSON_PROVIDER_MAP, parseKeysFromFile } from '../../lib/key-parser.js';

const messages = [{ role: 'user' as const, content: 'Say OK' }];
const json = (data: unknown) => new Response(JSON.stringify(data));
const sse = (model: string) => new Response(
  `data: ${JSON.stringify({ id: 's', object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, delta: { content: 'OK' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`,
);

describe('ClawRouterProvider (local proxy)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('registers with the dummy x402 key import', () => {
    expect(getProvider('clawrouter')).toBeInstanceOf(ClawRouterProvider);
    expect(AUTH_JSON_PROVIDER_MAP.clawrouter).toBe('clawrouter');
    expect(parseKeysFromFile('CLAWROUTER_API_KEY=x402', 'keys.env').keys[0].platform).toBe('clawrouter');
  });

  it('targets 127.0.0.1:8402 and forwards the stored key', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(json({
      model: 'nvidia/nemotron-3.5-lightning',
      choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
    }));
    // blockrun/auto is routed BY ClawRouter: the picked model legitimately
    // differs from the requested alias (unlike the direct BlockRun lane).
    const res = await new ClawRouterProvider().chatCompletion('x402', messages, 'blockrun/auto');
    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:8402/v1/chat/completions');
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer x402');
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ model: 'blockrun/auto' });
    expect(res._routed_via).toEqual({ platform: 'clawrouter', model: 'blockrun/auto' });
  });

  it('streams a routed pick without an identity rejection', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(sse('free/nemotron-3.5-lightning'));
    const chunks = [];
    for await (const c of new ClawRouterProvider().streamChatCompletion('x402', messages, 'free')) chunks.push(c);
    expect(chunks[0].model).toBe('free/nemotron-3.5-lightning');
  });

  it('validates against the local /models list', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(json({ data: [{ id: 'blockrun/auto' }] }));
    expect(await new ClawRouterProvider().validateKey('x402')).toBe(true);
    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:8402/v1/models');
  });

  it('accepts a bare-array model list', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(json([{ id: 'blockrun/auto' }]));
    expect(await new ClawRouterProvider().validateKey('x402')).toBe(true);
  });

  it('rejects squatters without a real model list (empty, id-less, or shapeless)', async () => {
    for (const body of [{ data: [] }, { data: [{ name: 'x' }] }, { hello: 'world' }]) {
      vi.spyOn(global, 'fetch').mockResolvedValue(json(body));
      await expect(new ClawRouterProvider().validateKey('x402')).rejects.toMatchObject({ status: 200 });
      vi.restoreAllMocks();
    }
  });
});
