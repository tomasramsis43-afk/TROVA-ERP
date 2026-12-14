import { BadRequestException, Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { AgingReportService } from './aging-report.service';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { InventoryReportsService } from './inventory-reports.service';
import { Lang } from './export-tables';
import { renderPdf, renderXlsx } from './exporters';
import { ProfitabilityService } from './profitability.service';
import { REPORT_NAMES, ReportName, ReportTablesService } from './report-tables.service';
import { StatementsService } from './statements.service';
import { TradeReportsService } from './trade-reports.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@ApiTags('reports')
@ApiBearerAuth()
// Reports are the heaviest read queries: own tier with a per-user rate and a concurrency cap.
@RateLimit('report', 'report')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly statements: StatementsService,
    private readonly aging: AgingReportService,
    private readonly tables: ReportTablesService,
    private readonly profitability: ProfitabilityService,
    private readonly inventoryReports: InventoryReportsService,
    private readonly trade: TradeReportsService,
  ) {}

  @Get('dashboard')
  @RequirePermissions('reports:view')
  summary(@Query() q: DashboardQueryDto) {
    return this.dashboard.summary(q);
  }

  @Get('income-statement')
  @RequirePermissions('accounting:view', 'reports:view')
  income(@Query('from') from: string, @Query('to') to: string) {
    this.need(from, to);
    return this.statements.incomeStatement(from, to);
  }

  @Get('balance-sheet')
  @RequirePermissions('accounting:view', 'reports:view')
  balanceSheet(@Query('asOf') asOf?: string) {
    return this.statements.balanceSheet(asOf ?? new Date().toISOString().slice(0, 10));
  }

  @Get('cash-flow')
  @RequirePermissions('accounting:view', 'reports:view')
  cashFlow(@Query('from') from: string, @Query('to') to: string) {
    this.need(from, to);
    return this.statements.cashFlow(from, to);
  }

  @Get('vat')
  @RequirePermissions('accounting:view', 'reports:view')
  vat(@Query('from') from: string, @Query('to') to: string) {
    this.need(from, to);
    return this.statements.vatDeclaration(from, to);
  }

  @Get('aging/:type')
  @RequirePermissions('reports:view')
  agingReport(@Param('type') type: string, @Query('asOf') asOf?: string) {
    if (type !== 'customers' && type !== 'suppliers') throw new BadRequestException('type must be customers or suppliers');
    return this.aging.report(type === 'customers' ? 'CUSTOMER' : 'SUPPLIER', asOf);
  }

  /** Gross profit by product, customer or geographic area, net of returns. */
  @Get('profitability')
  @RequirePermissions('reports:view')
  profitabilityReport(
    @Query('dimension') dimension = 'product',
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    if (dimension !== 'product' && dimension !== 'customer' && dimension !== 'area') {
      throw new BadRequestException('dimension must be product, customer or area');
    }
    this.need(from, to);
    return this.profitability.report(dimension, from, to);
  }

  /** Stock valuation per warehouse and product, reconciled with the inventory ledger accounts. */
  @Get('inventory/valuation')
  @RequirePermissions('reports:view')
  inventoryValuation(@Query('warehouseId') warehouseId?: string) {
    return this.inventoryReports.valuation(warehouseId);
  }

  @Get('inventory/low-stock')
  @RequirePermissions('reports:view')
  lowStock(@Query('warehouseId') warehouseId?: string) {
    return this.inventoryReports.lowStock(warehouseId);
  }

  /** Products holding more stock than their maxLevel. */
  @Get('inventory/overstock')
  @RequirePermissions('reports:view')
  overstock(@Query('warehouseId') warehouseId?: string) {
    return this.inventoryReports.overstock(warehouseId);
  }

  @Get('inventory/slow-moving')
  @RequirePermissions('reports:view')
  slowMoving(@Query('days') days?: string) {
    return this.inventoryReports.slowMoving(days ? Number(days) : 90);
  }

  @Get('sales-by-product')
  @RequirePermissions('reports:view')
  salesByProduct(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('customerId') customerId?: string,
  ) {
    this.need(from, to);
    return this.trade.salesByProduct(from, to, warehouseId, customerId);
  }

  @Get('sales-by-customer')
  @RequirePermissions('reports:view')
  salesByCustomer(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('areaId') areaId?: string,
    @Query('routeId') routeId?: string,
  ) {
    this.need(from, to);
    return this.trade.salesByCustomer(from, to, areaId, routeId);
  }

  @Get('sales-by-area')
  @RequirePermissions('reports:view')
  salesByArea(@Query('from') from: string, @Query('to') to: string) {
    this.need(from, to);
    return this.trade.salesByArea(from, to);
  }

  @Get('sales-matrix')
  @RequirePermissions('reports:view')
  salesMatrix(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('mode') mode: 'product_area' | 'product_customer' = 'product_area',
  ) {
    if (mode !== 'product_area' && mode !== 'product_customer') {
      throw new BadRequestException('mode must be product_area or product_customer');
    }
    this.need(from, to);
    return this.trade.salesMatrix(from, to, mode);
  }

  @Get('purchases-by-product')
  @RequirePermissions('reports:view')
  purchasesByProduct(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('supplierId') supplierId?: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    this.need(from, to);
    return this.trade.purchasesByProduct(from, to, supplierId, warehouseId);
  }

  @Get('purchases-by-supplier')
  @RequirePermissions('reports:view')
  purchasesBySupplier(@Query('from') from: string, @Query('to') to: string) {
    this.need(from, to);
    return this.trade.purchasesBySupplier(from, to);
  }

  /** `format` is xlsx (default) or pdf; `lang` is ar or en. */
  @RateLimit('export', 'export')
  @Get('export/:report')
  @RequirePermissions('accounting:view', 'reports:view')
  async export(
    @Param('report') report: string,
    @Query('format') format = 'xlsx',
    @Query('lang') lang = 'en',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('asOf') asOf?: string,
  ) {
    if (!(REPORT_NAMES as readonly string[]).includes(report)) throw new BadRequestException(`Unknown report; one of ${REPORT_NAMES.join(', ')}`);
    if (format !== 'xlsx' && format !== 'pdf') throw new BadRequestException('format must be xlsx or pdf');
    if (lang !== 'ar' && lang !== 'en') throw new BadRequestException('lang must be ar or en');

    const timeoutMs = Number(process.env.REPORT_EXPORT_TIMEOUT_MS) || 60_000;
    const maxRows = Number(process.env.REPORT_EXPORT_MAX_ROWS) || 50_000;
    const maxBytes = Number(process.env.REPORT_EXPORT_MAX_BYTES) || 10 * 1024 * 1024;

    const table = await Promise.race([
      this.tables.build(report as ReportName, { from, to, asOf, lang: lang as Lang }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new BadRequestException('Export timed out')), timeoutMs)),
    ]);
    if (table.rows.length > maxRows) {
      throw new BadRequestException(`Export too large: ${table.rows.length} rows exceeds the limit of ${maxRows}`);
    }
    const buffer = format === 'xlsx' ? await renderXlsx(table, lang as Lang) : await renderPdf(table, lang as Lang);
    if (buffer.byteLength > maxBytes) {
      throw new BadRequestException(`Export too large: ${(buffer.byteLength / 1024 / 1024).toFixed(1)} MB exceeds the limit of ${(maxBytes / 1024 / 1024).toFixed(0)} MB`);
    }
    return new StreamableFile(buffer, {
      type: format === 'xlsx' ? XLSX : 'application/pdf',
      disposition: `attachment; filename="${report}.${format}"`,
    });
  }

  private need(from?: string, to?: string): void {
    if (!from || !to) throw new BadRequestException('from and to dates are required');
  }
}
