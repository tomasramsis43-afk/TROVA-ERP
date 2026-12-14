import { shouldCompress } from './compression';

const req = (headers: Record<string, string> = { 'accept-encoding': 'gzip, br' }) => ({ headers }) as never;
const res = (type?: string) => ({ getHeader: (name: string) => (name.toLowerCase() === 'content-type' ? type : undefined) }) as never;

describe('shouldCompress', () => {
  it('compresses JSON and text', () => {
    expect(shouldCompress(req(), res('application/json; charset=utf-8'))).toBe(true);
    expect(shouldCompress(req(), res('text/html'))).toBe(true);
  });

  it('bypasses already-compressed binary payloads (PDF, XLSX, zip, images)', () => {
    expect(shouldCompress(req(), res('application/pdf'))).toBe(false);
    expect(shouldCompress(req(), res('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))).toBe(false);
    expect(shouldCompress(req(), res('application/zip'))).toBe(false);
    expect(shouldCompress(req(), res('image/png'))).toBe(false);
  });

  it('honours the opt-out header and never buffers event streams', () => {
    expect(shouldCompress(req({ 'x-no-compression': '1' }), res('application/json'))).toBe(false);
    expect(shouldCompress(req(), res('text/event-stream'))).toBe(false);
  });
});
