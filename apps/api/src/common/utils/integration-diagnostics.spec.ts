import { checkEnv, integrationDiagnostics } from './integration-diagnostics';

describe('integration diagnostics', () => {
  it('reports missing variables without exposing their values', () => {
    const result = checkEnv(['ETA_CLIENT_ID', 'ETA_CLIENT_SECRET'], { ETA_CLIENT_ID: 'visible-name-only' });
    expect(result.configured).toBe(false);
    expect(result.missing).toEqual(['ETA_CLIENT_SECRET']);
    expect(JSON.stringify(result)).not.toContain('visible-name-only');
  });

  it('summarizes all optional integrations in production mode', () => {
    const result = integrationDiagnostics({
      ETA_ENV: 'production',
      ETA_CLIENT_ID: 'id',
      ETA_CLIENT_SECRET: 'secret',
      ETA_CERT_PFX_BASE64: 'cert',
      ETA_ISSUER_TIN: 'tin',
      WHATSAPP_TOKEN: 'token',
      WHATSAPP_PHONE_NUMBER_ID: 'phone',
      GOOGLE_VISION_API_KEY: 'key',
    });
    expect(result.eta).toEqual({
      configured: true,
      missing: [],
      environment: 'production',
      baseUrl: 'https://api.invoicing.eta.gov.eg',
    });
    expect(result.whatsapp.configured).toBe(true);
    expect(result.ai).toEqual({ configured: true, missing: [], provider: 'google-vision' });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(JSON.stringify(result)).not.toContain('token');
    expect(JSON.stringify(result)).not.toContain('key');
  });
});
