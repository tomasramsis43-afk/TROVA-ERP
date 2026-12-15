import { SyncOpType } from './dto/sync.dto';

/**
 * Extra permission an operation type needs on top of the `sales:create` that guards POST /sync/push.
 * Only types whose normal endpoint permission is already part of the REPRESENTATIVE role are enforced here, so no
 * legitimate field device is locked out. Collections, expenses and new customers act through the representative's own
 * custody account / vehicle (the device cannot choose either), which is the server-side restriction for those types.
 */
const EXTRA_PERMISSIONS: Partial<Record<SyncOpType, readonly string[]>> = {
  [SyncOpType.VISIT]: ['routes:log_visit'],
  [SyncOpType.CONTRACT_COLLECTION]: ['contracts:collect'],
  [SyncOpType.CONTRACT_VISIT]: ['contracts:update'],
  [SyncOpType.CONTRACT_SIGN]: ['contracts:sign_in_field'],
};

/** Returns the first required permission the user lacks for this operation type, or null when allowed. */
export function missingPermission(type: SyncOpType, granted: readonly string[]): string | null {
  for (const code of EXTRA_PERMISSIONS[type] ?? []) if (!granted.includes(code)) return code;
  return null;
}
