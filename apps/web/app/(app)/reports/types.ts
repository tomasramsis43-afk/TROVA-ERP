export interface Row { code: string; nameAr: string; nameEn: string; amount: string }
export interface Income {
  from: string; to: string; revenue: Row[]; totalRevenue: string; costOfGoodsSold: Row[]; totalCostOfGoodsSold: string;
  grossProfit: string; operatingExpenses: Row[]; totalOperatingExpenses: string; netProfit: string;
}
export interface Balance {
  asOf: string; assets: Row[]; totalAssets: string; liabilities: Row[]; totalLiabilities: string;
  equity: Row[]; currentEarnings: string; totalEquity: string; totalLiabilitiesAndEquity: string; balanced: boolean;
}
export interface CashFlow { openingCash: string; lines: { source: string; inflow: string; outflow: string; net: string }[]; totalInflow: string; totalOutflow: string; netChange: string; closingCash: string }
export interface VatDeclaration { from: string; to: string; outputVat: string; inputVat: string; netVat: string }
export interface SimpleOption { id: string; code?: string; nameAr: string; nameEn?: string | null }
export interface AgingRow { id: string; code: string; nameAr: string; nameEn: string; current: string; days1to30: string; days31to60: string; days61to90: string; over90: string; total: string; unappliedCredit: string }
export interface AgingReport { type: string; asOf: string; rows: AgingRow[]; totals: { current: string; days1to30: string; days31to60: string; days61to90: string; over90: string; total: string; unappliedCredit: string } }
export interface ProfitRow { key: string; code: string; nameAr: string; nameEn: string | null; quantity: string; revenue: string; cost: string; profit: string; marginPercent: string; invoices: number }
export interface ProfitReport { from: string; to: string; dimension: string; rows: ProfitRow[]; totals: { revenue: string; cost: string; profit: string; marginPercent: string } }

export interface ValRow { warehouseId: string; warehouseNameAr: string; warehouseNameEn: string; productId: string; productCode: string; productNameAr: string; productNameEn: string; quantity: string; avgCost: string; valuationCost: string; value: string }
export interface GlPair { stockValue: string; glBalance: string; difference: string }
export interface ValuationReport { method: 'FIFO' | 'WEIGHTED_AVERAGE'; totalValue: string; rows: ValRow[]; glComparison: { inventory: GlPair; vehicleStock: GlPair } | null }
export interface LowRow { productId: string; code: string; nameAr: string; nameEn: string; onHand: string; reorderLevel: string; minLevel: string; shortfall: string; belowMin: boolean }
export interface OverRow { productId: string; code: string; nameAr: string; nameEn: string; onHand: string; maxLevel: string; excess: string; excessValue: string }
export interface SlowRow { productId: string; code: string; nameAr: string; nameEn: string; quantity: string; value: string; lastSaleDate: string | null }
export interface SlowReport { days: number; rows: SlowRow[] }

export interface TradeProductRow { productId: string; code: string; nameAr: string; nameEn: string; soldQty: string; returnedQty: string; netQty: string; netSales: string; cost: string; profit: string }
export interface TradeCustomerRow { customerId: string; code: string; nameAr: string; nameEn: string; areaNameAr: string; areaNameEn: string; invoiceCount: number; returnCount: number; netSales: string; vat: string; total: string; profit: string }
export interface TradeAreaRow { areaId: string; nameAr: string; nameEn: string; invoiceCount: number; netSales: string; vat: string; total: string; profit: string }
export interface TradeMatrixRow { productCode: string; productNameAr: string; productNameEn: string; dimCode: string; dimNameAr: string; dimNameEn: string; qty: string; netSales: string; profit: string }
export interface TradePurchaseProductRow { productId: string; code: string; nameAr: string; nameEn: string; purchasedQty: string; returnedQty: string; netQty: string; netAmount: string }
export interface TradePurchaseSupplierRow { supplierId: string; code: string; nameAr: string; nameEn: string; invoiceCount: number; returnCount: number; subtotal: string; vat: string; shipping: string; total: string }
export interface TradeReport { from: string; to: string; rows: Record<string, unknown>[] }

export type TradeView = 'sales-product' | 'sales-customer' | 'sales-area' | 'matrix' | 'purchase-product' | 'purchase-supplier';
