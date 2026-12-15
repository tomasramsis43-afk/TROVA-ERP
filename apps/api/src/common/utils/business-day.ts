/**
 * The company's calendar day. Plans, visits, contract and filter dates follow the business's own clock (Egypt by
 * default), not UTC: otherwise between midnight and 02:00/03:00 Cairo time the server would still be on yesterday.
 * Set BUSINESS_TIMEZONE (an IANA name) to run the company in another zone.
 */
const ZONE = process.env.BUSINESS_TIMEZONE || 'Africa/Cairo';

/** Today's date (YYYY-MM-DD) in the business time zone. */
export function businessDayIso(now: Date = new Date(), zone: string = ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Today in the business time zone, as the midnight-UTC Date that `@db.Date` columns store. */
export function businessToday(now: Date = new Date()): Date {
  return new Date(`${businessDayIso(now)}T00:00:00.000Z`);
}
