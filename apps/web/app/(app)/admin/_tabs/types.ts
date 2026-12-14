

export interface User { id: string; email: string; fullName: string; isActive: boolean; locale: string; branch: { id: string; code: string; nameAr: string; nameEn: string } | null; roles: { role: { code: string; nameAr: string; nameEn: string } }[]; updatedAt: string; branchId?: string | null; partyType?: string | null; partyId?: string | null; deletedAt?: string | null }
export interface UserDetail extends User { branchId: string | null; partyType: string | null; partyId: string | null; deletedAt: string | null }
export interface UserSession { id: string; ip: string; userAgent: string; createdAt: string; expiresAt: string }
export interface SessionList { items: UserSession[]; total: number }
export interface ResetResult { ok: true; token: string; expiresAt: string }
export interface Role { id: string; code: string; nameAr: string; nameEn: string; isSystem: boolean; userCount: number; permissionCodes: string[] }
export interface Perm { id: string; code: string; description: string | null }
export interface Setting { key: string; value: unknown }
export interface Period { id: string; name: string; startDate: string; endDate: string; status: string; _count?: { entries: number } }
export interface Audit { id: string; userId: string | null; action: string; entity: string; entityId: string | null; createdAt: string; user?: { email: string } | null; newData?: unknown; reason?: string | null }
