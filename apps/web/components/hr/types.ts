

export type Option = { value: string; label: string };
export type EmployeeRow = { id: string; code: string; nameAr: string; nameEn?: string | null };
export interface ImportResult { received: number; imported: number; duplicates: number; invalid: number; unknownCodes: string[]; unknownRows: number }
export interface ProcessResult { days: number; processed: number; late: number; absent: number; skipped: number; skippedDetails: { code: string; date: string; reason: string }[] }
