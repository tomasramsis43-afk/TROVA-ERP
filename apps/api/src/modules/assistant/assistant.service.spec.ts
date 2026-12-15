import { ServiceUnavailableException } from '@nestjs/common';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { AssistantService } from './assistant.service';
import { toolsFor } from './assistant.tools';

const user = (permissions: string[]): AuthUser => ({ id: 'u1', email: 'a@b.c', roles: ['ACCOUNTANT'], permissions, branchId: null, organizationId: 'o1' });
const reply = (parts: unknown[], ok = true, status = 200) => ({ ok, status, json: async () => (ok ? { candidates: [{ content: { role: 'model', parts } }] } : { error: { status: 'RESOURCE_EXHAUSTED' } }) }) as unknown as Response;

function build(responses: Response[]) {
  const request = jest.fn();
  responses.forEach((r) => request.mockResolvedValueOnce(r));
  const accounts = { list: jest.fn().mockResolvedValue([{ code: 'CB1', kind: 'CASHBOX', nameAr: 'خزينة', nameEn: 'Cash', balance: '100.50' }, { code: 'BK1', kind: 'BANK', nameAr: 'بنك', nameEn: 'Bank', balance: '49.50' }]) };
  const svc = new AssistantService({ request } as any, accounts as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  return { svc, request, accounts };
}

describe('AssistantService', () => {
  const env = { ...process.env };
  beforeEach(() => { process.env.GEMINI_API_KEY = 'test-key'; });
  afterEach(() => { process.env = { ...env }; });

  it('refuses to run without a Gemini key', async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(build([]).svc.chat([{ role: 'user', content: 'hi' }], user([]))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('offers only the tools the user has permission for', () => {
    expect(toolsFor(user([])).map((t) => t.name)).toEqual([]);
    expect(toolsFor(user(['treasury:view'])).map((t) => t.name)).toEqual(['cash_and_bank_balances']);
  });

  it('runs a tool as the signed-in user and returns the model answer', async () => {
    const u = user(['treasury:view']);
    const { svc, request, accounts } = build([
      reply([{ functionCall: { name: 'cash_and_bank_balances', args: {} } }]),
      reply([{ text: 'الإجمالي 150.00' }]),
    ]);
    const out = await svc.chat([{ role: 'user', content: 'كام في الخزنة والبنك؟' }], u);
    expect(accounts.list).toHaveBeenCalledWith(u);
    expect(out).toEqual({ reply: 'الإجمالي 150.00', toolsUsed: ['cash_and_bank_balances'] });
    // The tool result (total 150.00) is sent back to the model, and the key travels in a header, never the URL.
    const second = JSON.parse(request.mock.calls[1][2].body);
    expect(JSON.stringify(second.contents)).toContain('150.00');
    expect(request.mock.calls[0][1]).not.toContain('test-key');
    expect(request.mock.calls[0][2].headers['x-goog-api-key']).toBe('test-key');
  });

  it('never runs a tool the user may not use, even if the model asks for it', async () => {
    const { svc, accounts, request } = build([
      reply([{ functionCall: { name: 'cash_and_bank_balances', args: {} } }]),
      reply([{ text: 'لا أستطيع رؤية ذلك' }]),
    ]);
    await svc.chat([{ role: 'user', content: 'cash?' }], user([]));
    expect(accounts.list).not.toHaveBeenCalled();
    expect(JSON.stringify(JSON.parse(request.mock.calls[1][2].body).contents)).toContain('not available');
  });

  it('tells the admin why Google rejected a key, without echoing the key', async () => {
    const bad = { ok: false, status: 400, json: async () => ({ error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }) } as unknown as Response;
    const { svc } = build([bad]);
    await expect(svc.chat([{ role: 'user', content: 'hi' }], user([]))).rejects.toThrow(/API key not valid/);
    await expect(build([bad]).svc.chat([{ role: 'user', content: 'hi' }], user([]))).rejects.not.toThrow(/test-key/);
  });

  it('turns a quota error into a clear unavailable response', async () => {
    const { svc } = build([reply([], false, 429)]);
    await expect(svc.chat([{ role: 'user', content: 'hi' }], user([]))).rejects.toThrow(/busy/);
  });
});
