import { loadEnv } from './env';

describe('environment validation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      JWT_ACCESS_SECRET: 'a-long-access-secret-for-tests',
      JWT_REFRESH_SECRET: 'a-long-refresh-secret-for-tests',
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('accepts a bare origin and normalizes a trailing slash', () => {
    process.env.CORS_ORIGINS = 'https://erp.example.com/';
    expect(loadEnv().corsOrigins).toEqual(['https://erp.example.com']);
  });

  it('rejects a wildcard in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.CORS_ORIGINS = '*';
    expect(() => loadEnv()).toThrow(/CORS_ORIGINS/);
  });

  it('rejects an origin with a path', () => {
    process.env.NODE_ENV = 'development';
    process.env.CORS_ORIGINS = 'https://erp.example.com/api';
    expect(() => loadEnv()).toThrow(/bare http\(s\) origin/);
  });

  it('rejects invalid ports and short secrets', () => {
    process.env.API_PORT = '70000';
    expect(() => loadEnv()).toThrow(/API_PORT/);
    process.env.API_PORT = '3001';
    process.env.JWT_ACCESS_SECRET = 'short';
    expect(() => loadEnv()).toThrow(/JWT_ACCESS_SECRET/);
  });
});
