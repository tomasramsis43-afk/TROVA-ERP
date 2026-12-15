/**
 * Where the phone's back button goes from each screen, or null on the home screen (Android then leaves the app).
 * Screens reached from the "More" menu go back to it; forms opened from a customer go back to that customer.
 */
export function backTarget(tab: string, from: { contract?: string } = {}): string | null {
  switch (tab) {
    case 'today':
      return null;
    case 'customerDetail':
      return 'customers';
    case 'photoCapture':
    case 'newContract':
      return 'customerDetail';
    case 'contract':
      return from.contract ?? 'contracts';
    case 'receiptPreview':
      return 'summary';
    case 'return': case 'van': case 'summary': case 'close': case 'sync': case 'route': case 'custody':
    case 'printer': case 'stocktake': case 'contracts': case 'cartridges': case 'repReport': case 'pinSetup':
    case 'notifications':
      return 'more';
    default:
      return 'today';
  }
}
