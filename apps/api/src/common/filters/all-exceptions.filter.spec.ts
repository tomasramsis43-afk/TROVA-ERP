import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { AllExceptionsFilter, TOO_MANY_REQUESTS_MESSAGE } from './all-exceptions.filter';

function hostFor(res: ReturnType<typeof mockResponse>, requestId?: string): ArgumentsHost {
  const req = { method: 'GET', originalUrl: '/x', url: '/x', requestId };
  return { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
}

function mockResponse(headers: Record<string, string> = {}) {
  const store = { ...headers };
  const res = {
    status: jest.fn(),
    json: jest.fn(),
    getHeader: jest.fn((name: string) => store[name.toLowerCase()] ?? store[name]),
    setHeader: jest.fn((name: string, value: string) => {
      store[name.toLowerCase()] = value;
    }),
  };
  res.status.mockReturnValue(res);
  return res;
}

describe('AllExceptionsFilter', () => {
  it('answers rate-limited requests with a bilingual 429 body', () => {
    const res = mockResponse();
    new AllExceptionsFilter().catch(new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS), hostFor(res));
    expect(res.status).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS);
    expect(res.json.mock.calls[0][0].error).toEqual({ message: TOO_MANY_REQUESTS_MESSAGE });
  });

  it('exposes Retry-After in the body and guarantees x-request-id on a 429', () => {
    const res = mockResponse({ 'retry-after': '17' });
    new AllExceptionsFilter().catch(new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS), hostFor(res, 'req-123'));
    const body = res.json.mock.calls[0][0];
    expect(body.error).toEqual({ message: TOO_MANY_REQUESTS_MESSAGE, retryAfterSeconds: 17 });
    expect(body.requestId).toBe('req-123');
    expect(res.setHeader).toHaveBeenCalledWith('x-request-id', 'req-123');
  });

  it('leaves other HTTP errors untouched', () => {
    const res = mockResponse();
    new AllExceptionsFilter().catch(new HttpException('nope', HttpStatus.FORBIDDEN), hostFor(res));
    expect(res.status).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(res.json.mock.calls[0][0].error).toEqual({ message: 'nope' });
  });
});
