import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RedisService } from '../../infra/redis/redis.service';
import { OperationalSignals } from '../observability/operational-signals.service';
import { RATE_LIMIT_KEY, SKIP_RATE_LIMIT_KEY } from './rate-limit.decorators';
import { PostAuthRateLimitGuard, PreAuthRateLimitGuard } from './rate-limit.guard';
import { RateLimitStore } from './rate-limit.store';

interface Fake {
  req: Record<string, unknown>;
  res: { headers: Record<string, string>; setHeader: jest.Mock; getHeader: jest.Mock; once: jest.Mock; close: () => void };
  ctx: ExecutionContext;
}

function build(meta: { spec?: unknown; skip?: boolean }, req: Record<string, unknown>): Fake {
  const closers: (() => void)[] = [];
  const headers: Record<string, string> = {};
  const res = {
    headers,
    setHeader: jest.fn((k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    }),
    getHeader: jest.fn((k: string) => headers[k.toLowerCase()]),
    once: jest.fn((_e: string, fn: () => void) => closers.push(fn)),
    close: () => closers.forEach((fn) => fn()),
  };
  class Controller {}
  const handler = function handle() {};
  const reflectorStub = {
    getAllAndOverride: (key: string) => (key === RATE_LIMIT_KEY ? meta.spec : key === SKIP_RATE_LIMIT_KEY ? meta.skip : undefined),
  } as unknown as Reflector;
  (build as unknown as { reflector: Reflector }).reflector = reflectorStub;
  const ctx = {
    getType: () => 'http',
    getClass: () => Controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { req, res, ctx };
}

function guards() {
  const signals = new OperationalSignals();
  const store = new RateLimitStore(new RedisService(null));
  const make = <T>(Guard: new (r: Reflector, s: RateLimitStore, o: OperationalSignals) => T, fake: Fake): T =>
    new Guard((build as unknown as { reflector: Reflector }).reflector, store, signals);
  return { signals, store, make };
}

async function status(promise: Promise<boolean>): Promise<number> {
  try {
    await promise;
    return 200;
  } catch (error) {
    if (error instanceof HttpException) return error.getStatus();
    throw error;
  }
}

describe('rate-limit guards', () => {
  it('resolves both guards through Nest dependency injection', async () => {
    const store = {
      hit: jest.fn().mockResolvedValue({ count: 1, ttlMs: 60_000 }),
      acquire: jest.fn().mockResolvedValue({ acquired: true, inFlight: 1, release: jest.fn() }),
    };
    const signals = { recordRateLimited: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: Reflector, useValue: new Reflector() },
        { provide: RateLimitStore, useValue: store },
        { provide: OperationalSignals, useValue: signals },
        PreAuthRateLimitGuard,
        PostAuthRateLimitGuard,
      ],
    }).compile();

    const preAuth = moduleRef.get(PreAuthRateLimitGuard);
    const postAuth = moduleRef.get(PostAuthRateLimitGuard);
    expect(preAuth).toBeInstanceOf(PreAuthRateLimitGuard);
    expect(postAuth).toBeInstanceOf(PostAuthRateLimitGuard);

    await moduleRef.close();
  });

  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it('auth tier: limits per IP and sets Retry-After + counts the rejection', async () => {
    process.env.RATE_LIMIT_AUTH_LOGIN_IP = '3';
    const { make, signals } = guards();
    const spec = { tier: 'auth', name: 'login', identifierFrom: 'email' };
    const codes: number[] = [];
    let last!: Fake;
    for (let i = 0; i < 5; i++) {
      last = build({ spec }, { ip: '9.9.9.9', headers: {}, body: { email: `u${i}@x.test` }, requestId: 'rid-1' });
      codes.push(await status(make(PreAuthRateLimitGuard, last).canActivate(last.ctx)));
    }
    expect(codes).toEqual([200, 200, 200, 429, 429]);
    expect(Number(last.res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(last.res.headers['x-request-id']).toBe('rid-1');
    expect(signals.rateLimitedCount(60)).toBe(2);
  });

  it('auth tier: limits per account even when every request comes from a different IP', async () => {
    process.env.RATE_LIMIT_AUTH_LOGIN_ACCOUNT = '2';
    const { make } = guards();
    const spec = { tier: 'auth', name: 'login', identifierFrom: 'email' };
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const f = build({ spec }, { ip: `10.0.0.${i}`, headers: {}, body: { email: 'Victim@Example.com ' } });
      codes.push(await status(make(PreAuthRateLimitGuard, f).canActivate(f.ctx)));
    }
    expect(codes).toEqual([200, 200, 429, 429]);
    // A different account is unaffected.
    const other = build({ spec }, { ip: '10.0.0.77', headers: {}, body: { email: 'someone@else.test' } });
    expect(await status(make(PreAuthRateLimitGuard, other).canActivate(other.ctx))).toBe(200);
  });

  it('portal register: limits guesses per customer code even when every request comes from a different IP', async () => {
    process.env.RATE_LIMIT_AUTH_REGISTER_ACCOUNT = '2';
    const { make } = guards();
    const spec = { tier: 'auth', name: 'register', identifierFrom: 'customerCode' };
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const f = build({ spec }, { ip: `10.1.0.${i}`, headers: {}, body: { customerCode: 'C-0001 ', email: `a${i}@x.test` } });
      codes.push(await status(make(PreAuthRateLimitGuard, f).canActivate(f.ctx)));
    }
    expect(codes).toEqual([200, 200, 429, 429]);
    const other = build({ spec }, { ip: '10.1.0.99', headers: {}, body: { customerCode: 'C-0002' } });
    expect(await status(make(PreAuthRateLimitGuard, other).canActivate(other.ctx))).toBe(200);
  });

  it('webhook tier: limits per connection and per IP independently', async () => {
    process.env.RATE_LIMIT_WEBHOOK_CONNECTION = '2';
    const { make } = guards();
    const spec = { tier: 'webhook', name: 'webhook' };
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const f = build({ spec }, { ip: `1.1.1.${i}`, headers: {}, query: { connectionId: 'conn-a' }, body: {} });
      codes.push(await status(make(PreAuthRateLimitGuard, f).canActivate(f.ctx)));
    }
    expect(codes).toEqual([200, 200, 429]);
    const b = build({ spec }, { ip: '1.1.1.9', headers: {}, query: { connectionId: 'conn-b' }, body: {} });
    expect(await status(make(PreAuthRateLimitGuard, b).canActivate(b.ctx))).toBe(200);
  });

  it('ignores a malformed connection id instead of using it as a key', async () => {
    process.env.RATE_LIMIT_WEBHOOK_CONNECTION = '1';
    const { make } = guards();
    const spec = { tier: 'webhook', name: 'webhook' };
    for (let i = 0; i < 3; i++) {
      const f = build({ spec }, { ip: `2.2.2.${i}`, headers: {}, query: { connectionId: 'bad id!' }, body: {} });
      expect(await status(make(PreAuthRateLimitGuard, f).canActivate(f.ctx))).toBe(200);
    }
  });

  it('sync tier: per-device limit and push concurrency cap, with slots released on close', async () => {
    process.env.RATE_LIMIT_SYNC_PUSH_CONCURRENCY = '2';
    const { make } = guards();
    const spec = { tier: 'sync', name: 'push' };
    const mk = () => build({ spec }, { ip: '3.3.3.3', headers: { 'x-device-id': 'dev-1' }, user: { id: 'user-1' }, body: {} });
    const a = mk();
    const b = mk();
    const c = mk();
    expect(await status(make(PostAuthRateLimitGuard, a).canActivate(a.ctx))).toBe(200);
    expect(await status(make(PostAuthRateLimitGuard, b).canActivate(b.ctx))).toBe(200);
    expect(await status(make(PostAuthRateLimitGuard, c).canActivate(c.ctx))).toBe(429);
    a.res.close();
    await new Promise((r) => setImmediate(r));
    const d = mk();
    expect(await status(make(PostAuthRateLimitGuard, d).canActivate(d.ctx))).toBe(200);
  });

  it('sync tier: per-device window is keyed by the x-device-id header or body.deviceId', async () => {
    process.env.RATE_LIMIT_SYNC_DEVICE = '1';
    const { make } = guards();
    const spec = { tier: 'sync', name: 'pull' };
    const first = build({ spec }, { ip: '4.4.4.4', headers: { 'x-device-id': 'dev-9' }, user: { id: 'u' }, body: {} });
    const second = build({ spec }, { ip: '4.4.4.4', headers: {}, user: { id: 'u' }, body: { deviceId: 'dev-9' } });
    const third = build({ spec }, { ip: '4.4.4.4', headers: { 'x-device-id': 'dev-other' }, user: { id: 'u' }, body: {} });
    expect(await status(make(PostAuthRateLimitGuard, first).canActivate(first.ctx))).toBe(200);
    expect(await status(make(PostAuthRateLimitGuard, second).canActivate(second.ctx))).toBe(429);
    expect(await status(make(PostAuthRateLimitGuard, third).canActivate(third.ctx))).toBe(200);
  });

  it('export tier: 10 per minute per user by default', async () => {
    const { make } = guards();
    const spec = { tier: 'export', name: 'export' };
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const f = build({ spec }, { ip: '5.5.5.5', headers: {}, user: { id: 'u-exp' }, body: {} });
      const result = await status(make(PostAuthRateLimitGuard, f).canActivate(f.ctx));
      codes.push(result);
      f.res.close();
    }
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it('default tier: per-user limit is per route, and anonymous routes skip the post-auth stage', async () => {
    process.env.THROTTLE_LIMIT = '2';
    const { make } = guards();
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const f = build({}, { ip: '6.6.6.6', headers: {}, user: { id: 'u-def' }, body: {} });
      codes.push(await status(make(PostAuthRateLimitGuard, f).canActivate(f.ctx)));
    }
    expect(codes).toEqual([200, 200, 429]);
    for (let i = 0; i < 5; i++) {
      const anon = build({}, { ip: '6.6.6.6', headers: {}, body: {} });
      expect(await status(make(PostAuthRateLimitGuard, anon).canActivate(anon.ctx))).toBe(200);
    }
  });

  it('respects @SkipRateLimit (health probes)', async () => {
    process.env.THROTTLE_IP_LIMIT = '1';
    const { make } = guards();
    for (let i = 0; i < 5; i++) {
      const f = build({ skip: true }, { ip: '7.7.7.7', headers: {}, body: {} });
      expect(await status(make(PreAuthRateLimitGuard, f).canActivate(f.ctx))).toBe(200);
    }
  });
});
