import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AdminService } from '../admin/admin.service';
import { ExternalHttpService } from '../../common/http/external-http.service';
import { OperationalSignals } from '../../common/observability/operational-signals.service';
import { RedisService } from '../../infra/redis/redis.service';
import * as forge from 'node-forge';

interface EtaConfig {
  env: 'sandbox' | 'production';
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  certPfxBase64: string;
  certPassword: string;
  issuerTin: string;
  issuerName: string;
  branchId: string;
  activityCode: string;
}

/** Egyptian Tax Authority (ETA) e-invoicing integration.
 *
 *  The implementation follows the ETA document v1.0 structure and the
 *  serialization/signature algorithm published in the ETA SDK. Signing uses a
 *  CADES-BES-compatible PKCS#7 envelope produced with node-forge from the
 *  taxpayer's eSeal certificate (PFX supplied through env).
 *
 *  NOTE: the exact canonicalization and signature acceptance must be validated
 *  against the ETA sandbox before going to production. */
@Injectable()
export class EtaService {
  private readonly logger = new Logger(EtaService.name);
  private token: { value: string; expiresAt: number } | null = null;
  private readonly prisma: PrismaService;
  private readonly admin: AdminService;
  private readonly http: ExternalHttpService;

  constructor(prisma: PrismaService, admin: AdminService, http?: ExternalHttpService) {
    this.prisma = prisma;
    this.admin = admin;
    this.http = http ?? new ExternalHttpService(new RedisService(null), new OperationalSignals());
  }

  configured(): boolean {
    const c = this.config();
    return Boolean(c.clientId && c.clientSecret && c.certPfxBase64 && c.issuerTin);
  }

  private config(): EtaConfig {
    const env = (process.env.ETA_ENV ?? 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
    const baseUrl = env === 'production' ? 'https://api.invoicing.eta.gov.eg' : 'https://api.preprod.invoicing.eta.gov.eg';
    return {
      env,
      baseUrl,
      clientId: process.env.ETA_CLIENT_ID ?? '',
      clientSecret: process.env.ETA_CLIENT_SECRET ?? '',
      certPfxBase64: process.env.ETA_CERT_PFX_BASE64 ?? '',
      certPassword: process.env.ETA_CERT_PASSWORD ?? '',
      issuerTin: process.env.ETA_ISSUER_TIN ?? '',
      issuerName: process.env.ETA_ISSUER_NAME ?? '',
      branchId: process.env.ETA_BRANCH_ID ?? '0',
      activityCode: process.env.ETA_ACTIVITY_CODE ?? '',
    };
  }

  /** OAuth2 client-credentials token, cached until expiry. */
  async accessToken(): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt - 30_000) return this.token.value;
    const c = this.config();
    if (!c.clientId || !c.clientSecret) throw new BadRequestException('ETA is not configured (missing client credentials)');
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: c.clientId,
      client_secret: c.clientSecret,
      scope: 'InvoicingAPI',
    });
    const res = await this.http.request('eta', `${c.baseUrl}/connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    }, { retries: 1 });
    if (!res.ok) {
      const text = await res.text();
      throw new BadRequestException(`ETA token request failed (${res.status}): ${text}`);
    }
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  /** Builds the ETA invoice document (v1.0) from one of our posted sales invoices. */
  async buildInvoiceDocument(invoiceId: string): Promise<Record<string, unknown>> {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        customer: true,
        warehouse: true,
        lines: { include: { product: true } },
      },
    });
    if (!inv) throw new BadRequestException('Invoice not found');
    if (inv.status !== 'POSTED') throw new BadRequestException('Only posted invoices can be submitted to ETA');

    const profile = await this.admin.companyProfile();
    const c = this.config();

    const issuerAddress = {
      branchId: c.branchId,
      country: 'EG',
      governate: profile.address || 'Cairo Governorate',
      regionCity: profile.address || 'Cairo',
      street: profile.address || '',
      buildingNumber: '1',
    };

      const receiverType = 'P';
    const receiver: Record<string, unknown> = {
      type: receiverType,
      name: inv.customer ? (inv.customer.nameAr || inv.customer.nameEn || 'Customer') : 'Cash customer',
    };
    if (inv.customer?.address) {
      receiver.address = {
        country: 'EG',
        governate: inv.customer.address,
        regionCity: inv.customer.address,
        street: inv.customer.address,
        buildingNumber: '1',
      };
    }

    const lines = inv.lines.map((l) => {
      const vatLine = inv.vatTotal.gt(0)
        ? inv.vatTotal.times(l.lineNet.toString()).dividedBy(inv.subtotal.minus(inv.discountTotal).toString() || '1')
        : 0;
      const taxableItems = inv.vatTotal.gt(0)
        ? [{ taxType: 'T1', amount: Number(vatLine.toFixed(5)), subType: 'V009', rate: 14 }]
        : [];
      return {
        description: l.product.nameAr || l.product.nameEn || l.product.code,
        itemType: 'EGS',
        itemCode: l.product.code,
        unitType: 'EA',
        quantity: Number(l.baseQty.toString()),
        unitValue: {
          currencySold: 'EGP',
          amountEGP: Number(Number(l.unitPrice.toString()).toFixed(5)),
          amountSold: 0,
          currencyExchangeRate: 0,
        },
        salesTotal: Number((Number(l.baseQty.toString()) * Number(l.unitPrice.toString())).toFixed(5)),
        total: Number(Number(l.lineNet.toString()).toFixed(5)),
        valueDifference: 0,
        totalTaxableFees: 0,
        netTotal: Number(Number(l.lineNet.toString()).toFixed(5)),
        itemsDiscount: 0,
        taxableItems,
        internalCode: l.product.code,
      };
    });

    const doc: Record<string, unknown> = {
      issuer: {
        type: 'B',
        id: c.issuerTin,
        name: profile.nameAr || c.issuerName || 'Company',
        address: issuerAddress,
      },
      receiver,
      documentType: 'i',
      documentTypeVersion: '1.0',
      dateTimeIssued: new Date(inv.invoiceDate).toISOString().replace(/\.\d{3}Z$/, 'Z'),
      taxpayerActivityCode: c.activityCode || '0000',
      internalId: String(inv.number),
      invoiceLines: lines,
      totalSalesAmount: Number(Number(inv.subtotal.toString()).toFixed(5)),
      totalDiscountAmount: Number(Number(inv.discountTotal.toString()).toFixed(5)),
      netAmount: Number(Number(inv.subtotal.minus(inv.discountTotal).toString()).toFixed(5)),
      taxTotals: inv.vatTotal.gt(0) ? [{ taxType: 'T1', amount: Number(Number(inv.vatTotal.toString()).toFixed(5)) }] : [],
      extraDiscountAmount: 0,
      totalItemsDiscountAmount: Number(Number(inv.discountTotal.toString()).toFixed(5)),
      totalAmount: Number(Number(inv.total.toString()).toFixed(5)),
    };
    return doc;
  }

  /** Canonical serialization per ETA algorithm (JSON variant). */
  private canonicalize(value: unknown, key?: string): string {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) {
      const name = (key ?? '').toUpperCase();
      let out = `"${name}"`;
      for (const item of value) {
        out += `"${name}"` + this.canonicalize(item, key);
      }
      return out;
    }
    if (typeof value === 'object') {
      let out = '';
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out += `"${k.toUpperCase()}"` + this.canonicalize(v, k);
      }
      return out;
    }
    return `"${String(value)}"`;
  }

  /** Signs the canonical document with the taxpayer eSeal (PFX from env). */
  private signDocument(doc: Record<string, unknown>): string {
    const c = this.config();
    if (!c.certPfxBase64) throw new BadRequestException('ETA certificate (PFX) is not configured');
    const p12Der = forge.util.decode64(c.certPfxBase64);
    const p12Asn1 = forge.asn1.fromDer(p12Der);
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, c.certPassword || undefined);
    const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
    const key = (keyBags[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [])[0]?.key;
    const cert = (certBags[forge.pki.oids.certBag] ?? [])[0]?.cert;
    if (!key || !cert) throw new BadRequestException('Could not read key/certificate from PFX');

    const canonical = this.canonicalize(doc);
    const md = forge.md.sha256.create();
    md.update(canonical, 'utf8');
    const digest = md.digest().getBytes();

    const p7 = forge.pkcs7.createSignedData();
    p7.content = forge.util.createBuffer(canonical, 'utf8');
    p7.addCertificate(cert);
    p7.addSigner({
      key,
      certificate: cert,
      digestAlgorithm: forge.pki.oids.sha256,
      authenticatedAttributes: [
        { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
        { type: forge.pki.oids.messageDigest, value: digest },
        { type: forge.pki.oids.signingTime, value: new Date() as any },
      ],
    });
    p7.sign();
    const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
    return forge.util.encode64(der);
  }

  /** Submits a single posted invoice to ETA. */
  async submitInvoice(invoiceId: string): Promise<{ uuid: string; status: string; submissionUuid: string }> {
    if (!this.configured()) throw new BadRequestException('ETA is not configured');
    const inv = await this.prisma.salesInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, etaUuid: true, status: true } });
    if (!inv) throw new BadRequestException('Invoice not found');
    if (inv.status !== 'POSTED') throw new BadRequestException('Only posted invoices can be submitted');
    if (inv.etaUuid) throw new BadRequestException('Invoice already submitted to ETA');

    const doc = await this.buildInvoiceDocument(invoiceId);
    const signature = this.signDocument(doc);
    const signedDoc = { ...doc, signatures: [{ type: 'I', value: signature }] };

    const token = await this.accessToken();
    const res = await this.http.request('eta', `${this.config().baseUrl}/api/v1.0/documentsubmissions/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documents: [signedDoc] }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      this.logger.error(`ETA submission failed: ${JSON.stringify(json)}`);
      throw new BadRequestException(`ETA submission failed (${res.status}): ${JSON.stringify(json)}`);
    }
    const submissionUuid = String(json.submissionUUID ?? '');
    const accepted = (json.acceptedDocuments as Array<{ uuid: string; internalId: string }> | undefined) ?? [];
    const docUuid = accepted[0]?.uuid ?? '';
    if (!docUuid) throw new BadRequestException('ETA did not return a document UUID');

    await this.prisma.salesInvoice.update({
      where: { id: invoiceId },
      data: { etaUuid: docUuid, etaStatus: 'SUBMITTED', etaSubmittedAt: new Date(), etaResponse: json as any },
    });
    return { uuid: docUuid, status: 'SUBMITTED', submissionUuid };
  }

  /** Polls ETA for the current status of a previously submitted document. */
  async refreshStatus(invoiceId: string): Promise<{ uuid: string; status: string }> {
    const inv = await this.prisma.salesInvoice.findUnique({ where: { id: invoiceId }, select: { etaUuid: true } });
    if (!inv?.etaUuid) throw new BadRequestException('Invoice has not been submitted to ETA');
    const token = await this.accessToken();
    const res = await this.http.request('eta', `${this.config().baseUrl}/api/v1.0/documents/${inv.etaUuid}/details`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const status = String((json as any)?.status ?? (json as any)?.documentStatus ?? 'UNKNOWN');
    await this.prisma.salesInvoice.update({ where: { id: invoiceId }, data: { etaStatus: status, etaResponse: json as any } });
    return { uuid: inv.etaUuid, status };
  }
}