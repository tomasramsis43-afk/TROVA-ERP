import compression from 'compression';
import type { Request, RequestHandler, Response } from 'express';

/** Payloads that are already compressed (or incompressible): recompressing wastes CPU and can corrupt downloads. */
const SKIP_TYPES = [
  'application/pdf',
  'application/zip',
  'application/gzip',
  'application/x-gzip',
  'application/octet-stream',
  'application/vnd.openxmlformats-officedocument', // xlsx / docx / pptx are zip containers
  'application/vnd.ms-excel',
  'application/x-7z-compressed',
  'application/x-rar-compressed',
  'image/',
  'video/',
  'audio/',
  'font/woff',
  'font/woff2',
];

/** Streams / small bodies below this size are not worth compressing. */
const THRESHOLD_BYTES = 1024;

export function shouldCompress(req: Pick<Request, 'headers'>, res: Pick<Response, 'getHeader'>): boolean {
  if (req.headers['x-no-compression']) return false;
  const type = String(res.getHeader('Content-Type') ?? '').toLowerCase();
  if (SKIP_TYPES.some((skip) => type.startsWith(skip))) return false;
  // Server-sent events must flush as they are written.
  if (type.startsWith('text/event-stream')) return false;
  return compression.filter(req as Request, res as Response);
}

/** gzip / brotli / deflate negotiated from Accept-Encoding, bypassing binary downloads. */
export function compressionMiddleware(): RequestHandler {
  return compression({ filter: shouldCompress, threshold: THRESHOLD_BYTES });
}
