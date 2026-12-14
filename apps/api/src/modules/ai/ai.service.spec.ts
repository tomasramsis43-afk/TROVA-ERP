import { BadRequestException } from '@nestjs/common';
import { AiService } from './ai.service';

describe('AiService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('parses English and Arabic invoice text', () => {
    const svc = new AiService({} as any);
    const parsed = svc.parseInvoiceText([
      'Invoice INV-1234',
      '15/01/2026',
      'Cairo 2 x 25.50',
      'منتج 3 × 10.00',
      'Total 81.00',
    ].join('\n'));
    expect(parsed.invoiceNumber).toBe('1234');
    expect(parsed.date).toBe('15/01/2026');
    expect(parsed.total).toBe('81.00');
    expect(parsed.lines).toEqual([
      { name: 'Cairo', qty: '2', price: '25.50' },
      { name: 'منتج', qty: '3', price: '10.00' },
    ]);
  });

  it('fails clearly when OCR is not configured', async () => {
    process.env.GOOGLE_VISION_API_KEY = '';
    await expect(new AiService({} as any).ocrImage('base64')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('extracts text from a mocked Google Vision response', async () => {
    process.env.GOOGLE_VISION_API_KEY = 'test-key';
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ responses: [{ fullTextAnnotation: { text: 'Invoice INV-9001\nTotal 100.00' } }] }),
    });
    (global as any).fetch = fetchMock;

    const result = await new AiService({} as any).ocrImage('aW1hZ2U=');
    expect(result).toEqual({ text: 'Invoice INV-9001\nTotal 100.00', provider: 'google-vision' });
    expect(fetchMock.mock.calls[0][0]).toContain('vision.googleapis.com');
    expect(fetchMock.mock.calls[0][1].body).toContain('aW1hZ2U=');
  });
});
