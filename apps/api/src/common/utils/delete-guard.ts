/**
 * Master-data deletion helper.
 *
 * ERP records that already have transactions must never be hard-deleted: the
 * foreign keys would either fail or orphan history. The professional behaviour
 * is to try a hard delete first (clean records) and fall back to deactivating
 * the record when it is referenced by history.
 */
export function isReferencedError(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  // P2003 = foreign key constraint failed, P2014 = required relation violation.
  return code === 'P2003' || code === 'P2014';
}
