import { afterEach, describe, expect, it, vi } from 'vitest';
import { NineRouterProvider } from '../../providers/nine-router.js';
import { getProvider } from '../../providers/index.js';
import { AUTH_JSON_PROVIDER_MAP, parseKeysFromFile } from '../../lib/key-parser.js';

const messages = [{ role: 'user' as const, content: 'Say OK' }];
const json = (data: unknown) => new Response(JSON.stringify(data));
const sse = (model: string) => new Response(
  `data: ${JSON.stringify({ id: 's', object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, delta: { content: 'OK' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`,
);

describe('NineRouterProvider (local proxy, not the remote router9 gateway)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('registers separately from router9 and imports dashboard keys', () => {
    expect(getProvider('9router')).toBeInstanceOf(NineRouterProvider);
    expect(getProvider('9router')).not.toBe(getProvider('router9'));
    expect(AUTH_JSON_PROVIDER_MAP['9router']).toBe('9router');
    expect(parseKeysFromFile('9ROUTER_API_KEY=sk_9router_test', 'keys.env').keys[0].platform).toBe('9router');
  });

  it('targets 127.0.0.1:20128 and forwards the dashboard key', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(json({
      model: 'kr/claude-sonnet-4.5',
      choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
    }));
    const res = await new NineRouterProvider().chatCompletion('sk_9router_test', messages, 'kr/claude-sonnet-4.5');
    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:20128/v1/chat/completions');
    expect(new Headers(fetch.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer sk_9router_test');
    expect(res._routed_via).toEqual({ platform: '9router', model: 'kr/claude-sonnet-4.5' });
  });

  it('streams a combo member pick without an identity rejection', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(sse('kr/glm-5'));
    const chunks = [];
    for await (const c of new NineRouterProvider().streamChatCompletion('sk_9router_test', messages, 'free-combo')) chunks.push(c);
    expect(chunks[0].model).toBe('kr/glm-5');
  });

  it('validates against the local /models list', async () => {
    const fetch = vi.spyOn(global, 'fetch').mockResolvedValue(json({ data: [{ id: 'kr/glm-5' }] }));
    expect(await new NineRouterProvider().validateKey('sk_9router_test')).toBe(true);
    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:20128/v1/models');
  });

  it('accepts a bare-array model list', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(json([{ id: 'kr/glm-5' }]));
    expect(await new NineRouterProvider().validateKey('sk_9router_test')).toBe(true);
  });

  it('rejects squatters without a real model list (empty, id-less, or shapeless)', async () => {
    for (const body of [{ data: [] }, { data: [{ name: 'x' }] }, { hello: 'world' }]) {
      vi.spyOn(global, 'fetch').mockResolvedValue(json(body));
      await expect(new NineRouterProvider().validateKey('sk_9router_test')).rejects.toMatchObject({ status: 200 });
      vi.restoreAllMocks();
    }
  });
});
