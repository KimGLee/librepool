import { describe, it, expect } from 'vitest';
import type { Request, Response } from 'express';
import { createLimiter, createProxyRateLimiter, createAdminRateLimiter } from '../../middleware/rateLimit.js';

function fakeReq(ip = '203.0.113.1'): Request {
  return { ip, socket: {} } as unknown as Request;
}

function fakeRes() {
  const headers = new Map<string, string>();
  const res = {
    headers,
    statusCode: 200,
    body: undefined as unknown,
    setHeader(name: string, value: string) { headers.set(name.toLowerCase(), value); return res; },
    status(code: number) { res.statusCode = code; return res; },
    json(payload: unknown) { res.body = payload; return res; },
  };
  return res as unknown as Response & { headers: Map<string, string>; statusCode: number; body: unknown };
}

function invoke(limiter: ReturnType<typeof createLimiter>, ip?: string) {
  const res = fakeRes();
  let nexted = false;
  limiter(fakeReq(ip), res, () => { nexted = true; });
  return { res, nexted };
}

describe('rate limiter', () => {
  it('429s the third request when the limit is 2, with Retry-After', () => {
    const limiter = createLimiter(2);
    expect(invoke(limiter).nexted).toBe(true);
    expect(invoke(limiter).nexted).toBe(true);
    const third = invoke(limiter);
    expect(third.nexted).toBe(false);
    expect(third.res.statusCode).toBe(429);
    expect(third.res.headers.get('retry-after')).toBeTruthy();
    expect(third.res.headers.get('x-ratelimit-limit')).toBe('2');
  });

  it('0 disables limiting entirely (no headers, always next)', () => {
    const limiter = createLimiter(0);
    for (let i = 0; i < 5; i++) {
      const { res, nexted } = invoke(limiter);
      expect(nexted).toBe(true);
      expect(res.headers.get('x-ratelimit-limit')).toBeUndefined();
    }
  });

  it('the proxy and admin limiters do not share counts', () => {
    const proxy = createProxyRateLimiter(1);
    const admin = createAdminRateLimiter(1);
    // Same IP through both: each allows its first request.
    expect(invoke(proxy).nexted).toBe(true);
    expect(invoke(admin).nexted).toBe(true);
    // Second through each is over its own limit.
    expect(invoke(proxy).res.statusCode).toBe(429);
    expect(invoke(admin).res.statusCode).toBe(429);
    // A different IP still has a fresh window on both.
    expect(invoke(proxy, '203.0.113.2').nexted).toBe(true);
    expect(invoke(admin, '203.0.113.2').nexted).toBe(true);
  });

  it('keeps the env-var defaults (120 proxy / 600 admin) when no limit is given', () => {
    delete process.env.PROXY_RATE_LIMIT_RPM;
    delete process.env.ADMIN_RATE_LIMIT_RPM;
    expect(invoke(createProxyRateLimiter()).res.headers.get('x-ratelimit-limit')).toBe('120');
    expect(invoke(createAdminRateLimiter()).res.headers.get('x-ratelimit-limit')).toBe('600');
  });
});
