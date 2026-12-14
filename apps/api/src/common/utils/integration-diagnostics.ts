/**
 * Reports whether optional integrations have the minimum configuration needed
 * to work. Only names and booleans leave this module — never secret values.
 */
export interface IntegrationCheck {
  configured: boolean;
  missing: string[];
}

export function checkEnv(names: string[], env: NodeJS.ProcessEnv = process.env): IntegrationCheck {
  const missing = names.filter((name) => !(env[name] ?? '').trim());
  return { configured: missing.length === 0, missing };
}

export function integrationDiagnostics(env: NodeJS.ProcessEnv = process.env) {
  const etaEnv = (env.ETA_ENV ?? 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const eta = checkEnv(['ETA_CLIENT_ID', 'ETA_CLIENT_SECRET', 'ETA_CERT_PFX_BASE64', 'ETA_ISSUER_TIN'], env);
  const whatsapp = checkEnv(['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'], env);
  const ai = checkEnv(['GOOGLE_VISION_API_KEY'], env);

  return {
    eta: { ...eta, environment: etaEnv, baseUrl: etaEnv === 'production' ? 'https://api.invoicing.eta.gov.eg' : 'https://api.preprod.invoicing.eta.gov.eg' },
    whatsapp,
    ai: { ...ai, provider: ai.configured ? 'google-vision' : 'none' },
  };
}
