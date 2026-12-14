import { ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { tenantStorage } from './tenant-context';

type QueryParams = Prisma.MiddlewareParams;
type DataObject = Record<string, unknown>;

const READ_MANY = new Set(['findMany', 'findFirst', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy']);
const READ_ONE = new Set(['findUnique', 'findUniqueOrThrow']);
const WRITE_MANY = new Set(['updateMany', 'deleteMany', 'updateManyAndReturn']);
const WRITE_ONE = new Set(['update', 'delete', 'upsert']);
const MAX_RELATION_DEPTH = 8;

function cloneArgs<T>(value: T): T {
  if (value === undefined || value === null) return value;
  return typeof structuredClone === 'function' ? structuredClone(value) : value;
}

function asObjects(value: unknown): DataObject[] {
  if (Array.isArray(value)) return value.filter((v): v is DataObject => !!v && typeof v === 'object');
  return value && typeof value === 'object' ? [value as DataObject] : [];
}

/** Converts a Prisma upsert into a create call once the tenant ownership pre-check finds no row. */
export function upsertCreateArgs(args: DataObject): DataObject {
  const createArgs: DataObject = { data: args.create };
  if (args.select !== undefined) createArgs.select = args.select;
  if (args.include !== undefined) createArgs.include = args.include;
  return createArgs;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private cachedDefaultOrgId: string | null | undefined;

  constructor() {
    super({
      // The deployed database (Neon) has high per-query latency, so the default 5s
      // interactive-transaction timeout is too short for multi-step business writes
      // (sales/purchases/payroll). Give them room to finish.
      transactionOptions: { maxWait: 10_000, timeout: 30_000 },
    });

    // Database-level tenant isolation. Every business table has an `organizationId`;
    // requests are bound to their organization by TenantContextInterceptor.
    this.$use(async (params: QueryParams, next) => {
      if (!params.model || params.model === 'Organization') return next(params);
      const ctx = tenantStorage.getStore();
      if (ctx?.bypass) return next(params);
      const orgId = ctx?.organizationId ?? (await this.defaultOrgId());
      if (!orgId || !this.isTenantModel(params.model)) return next(params);

      const args = cloneArgs(params.args ?? {}) as DataObject;
      const action = params.action;
      const branchId = ctx?.branchId ?? null;
      const branch = branchId ? this.branchWhere(params.model, branchId) : null;

      if (READ_MANY.has(action)) {
        args.where = this.mergeWhere({ ...(asObjects(args.where)[0] ?? {}), organizationId: orgId }, branch);
        return next({ ...params, args });
      }

      if (READ_ONE.has(action)) {
        const flat = this.flattenUniqueWhere(params.model, asObjects(args.where)[0] ?? {});
        const found = await next({
          ...params,
          action: action === 'findUnique' ? 'findFirst' : 'findFirstOrThrow',
          args: { ...args, where: this.mergeWhere({ ...flat, organizationId: orgId }, branch) },
        });
        return found;
      }

      if (action === 'create') {
        this.stampCreate(args.data, params.model, orgId);
        if (branchId) {
          this.stampBranchCreate(args.data, params.model, branchId);
          await this.assertBranchWrites(params.model, args.data, branchId, orgId);
        }
        return next({ ...params, args });
      }

      if (action === 'createMany' || action === 'createManyAndReturn') {
        this.stampCreate(args.data, params.model, orgId);
        if (branchId) {
          this.stampBranchCreate(args.data, params.model, branchId);
          await this.assertBranchWrites(params.model, args.data, branchId, orgId);
        }
        return next({ ...params, args });
      }

      if (WRITE_MANY.has(action)) {
        args.where = this.mergeWhere({ ...(asObjects(args.where)[0] ?? {}), organizationId: orgId }, branch);
        this.stampNestedWrites(args.data, params.model, orgId);
        if (branchId) await this.assertBranchWrites(params.model, args.data, branchId, orgId);
        return next({ ...params, args });
      }

      if (WRITE_ONE.has(action)) {
        const uniqueWhere = this.flattenUniqueWhere(params.model, asObjects(args.where)[0] ?? {});
        const owned = await next({
          ...params,
          action: 'findFirst',
          args: { where: this.mergeWhere({ ...uniqueWhere, organizationId: orgId }, branch) },
        });

        if (action === 'upsert') {
          // An upsert whose row does not exist yet must create, not 404. Prisma's
          // `where` is a unique selector, so it cannot carry the tenant predicate;
          // convert to an explicitly stamped create once ownership is established.
          if (!owned) {
            this.stampCreate(args.create, params.model, orgId);
            if (branchId) {
              this.stampBranchCreate(args.create, params.model, branchId);
              await this.assertBranchWrites(params.model, args.create, branchId, orgId);
            }
            return next({ ...params, action: 'create', args: upsertCreateArgs(args) });
          }
          this.stampNestedWrites(args.update, params.model, orgId);
          if (branchId) await this.assertBranchWrites(params.model, args.update, branchId, orgId);
          return next({ ...params, args });
        }

        if (!owned) throw new NotFoundException('Record not found in this organization');
        this.stampNestedWrites(args.data, params.model, orgId);
        if (branchId) await this.assertBranchWrites(params.model, args.data, branchId, orgId);
        return next({ ...params, args });
      }

      return next(params);
    });
  }

  private model(name: string) {
    return Prisma.dmmf.datamodel.models.find((m) => m.name === name);
  }

  private isTenantModel(model: string): boolean {
    return !!this.model(model)?.fields.some((f) => f.name === 'organizationId');
  }

  /**
   * A composite unique selector (`customerId_productId: {...}`) is valid only for
   * findUnique. Because tenant scoping converts those reads to findFirst, the
   * selector must be expanded into its flat fields before the tenant predicate
   * is added. The same applies to the ownership pre-check used by writes.
   */
  private flattenUniqueWhere(model: string, where: DataObject): DataObject {
    const definition = this.model(model);
    const fieldNames = new Set(definition?.fields.map((f) => f.name) ?? []);
    const selectors = new Set(
      (definition?.uniqueFields ?? []).map((fields) => fields.join('_')),
    );
    if (definition?.primaryKey) selectors.add(definition.primaryKey.fields.join('_'));

    const flat: DataObject = {};
    for (const [key, value] of Object.entries(where)) {
      const isCompositeSelector =
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        (selectors.has(key) ||
          (key.includes('_') &&
            Object.keys(value).length > 0 &&
            Object.keys(value).every((part) => fieldNames.has(part))));
      if (isCompositeSelector) Object.assign(flat, value as DataObject);
      else flat[key] = value;
    }
    return flat;
  }

  /** Resolves a relation field to its model from the Prisma DMMF, so nested writes can be scoped. */
  private relationModel(parent: string, field: string): string | undefined {
    const relation = this.model(parent)?.fields.find((f) => f.kind === 'object' && f.name === field);
    return relation && this.isTenantModel(relation.type) ? relation.type : undefined;
  }

  /** Adds the tenant id to a create payload and to every tenant-scoped nested create. */
  private stampCreate(data: unknown, model: string, orgId: string, depth = 0): void {
    if (depth > MAX_RELATION_DEPTH || !data || typeof data !== 'object') return;
    for (const row of asObjects(data)) {
      if (this.isTenantModel(model) && row.organizationId === undefined) row.organizationId = orgId;
      this.stampNestedWrites(row, model, orgId, depth);
    }
  }

  /** Walks relation operations inside a write payload, stamping only models that support tenancy. */
  private stampNestedWrites(data: unknown, model: string, orgId: string, depth = 0): void {
    if (depth > MAX_RELATION_DEPTH || !data || typeof data !== 'object') return;
    const row = asObjects(data)[0];
    if (!row) return;
    for (const [field, value] of Object.entries(row)) {
      const child = this.relationModel(model, field);
      if (!child || !value || typeof value !== 'object') continue;
      for (const relation of asObjects(value)) {
        this.stampCreate(relation.create, child, orgId, depth + 1);
        this.stampCreate((relation.createMany as DataObject | undefined)?.data, child, orgId, depth + 1);
        this.stampCreate((relation.createManyAndReturn as DataObject | undefined)?.data, child, orgId, depth + 1);
        for (const item of asObjects(relation.connectOrCreate)) {
          this.stampCreate(item.create, child, orgId, depth + 1);
        }
        for (const item of asObjects(relation.upsert)) {
          this.stampCreate(item.create, child, orgId, depth + 1);
          this.stampNestedWrites(item.update, child, orgId, depth + 1);
        }
        this.stampNestedWrites(relation.update, child, orgId, depth + 1);
      }
    }
  }

  // ---- branch isolation -------------------------------------------------
  //
  // Branch scoping is enforced on the same middleware layer as tenant scoping.
  // A branch user is confined to the warehouses of their branch, and therefore
  // to every document that references one. Ids cannot be swapped for another
  // branch's ids: the predicate is appended to reads, and writes are checked
  // before they run.

  /** Relation fields that point at a Warehouse (warehouseId, fromWarehouseId, toWarehouseId, ...). */
  private warehouseRelations(model: string) {
    const definition = this.model(model);
    if (!definition) return [];
    return definition.fields.filter(
      (field) =>
        field.kind === 'object' &&
        (field.relationFromFields ?? []).some((from) => from.toLowerCase().endsWith('warehouseid')),
    );
  }

  /**
   * Models without their own branch that inherit it from a parent relation. Chains are followed
   * (CommissionEntry -> Representative -> FinancialAccount). Every listed relation is OR-ed, so a
   * Voucher is visible from either the source or the destination cashbox.
   */
  private static readonly BRANCH_PARENTS: Record<string, string[]> = {
    Voucher: ['financialAccount', 'toFinancialAccount'],
    CashboxClosing: ['financialAccount'],
    BankReconciliation: ['financialAccount'],
    ReconciledLine: ['reconciliation'],
    Representative: ['financialAccount'],
    CommissionEntry: ['representative'],
    RepClosing: ['representative'],
    RepClosingLine: ['closing'],
    RouteVisit: ['representative'],
    JournalLine: ['entry'],
    PayrollLine: ['run'],
    EmployeeAdvance: ['employee'],
    Attendance: ['employee'],
    LeaveRequest: ['employee'],
    PunchLog: ['employee'],
    PerformanceReview: ['employee'],
    Promotion: ['employee'],
    EmployeeDocument: ['employee'],
  };

  /** Models that carry their own `branchId` column (User is managed by its own service rules). */
  private hasOwnBranch(model: string): boolean {
    return model !== 'User' && !!this.model(model)?.fields.some((f) => f.name === 'branchId' && f.kind === 'scalar');
  }

  /** Branch predicate for a model, or null when the model has no branch dimension. */
  private branchWhere(model: string, branchId: string, depth = 0): DataObject | null {
    if (depth > 4) return null;
    if (model === 'Branch') return { id: branchId };
    // Invoice lines belong to the branch of their parent document. Use the parent as the
    // authoritative owner so a mismatched legacy warehouse reference cannot widen access.
    if (model === 'SalesInvoiceLine' || model === 'PurchaseInvoiceLine') return { invoice: { branchId } };
    if (this.hasOwnBranch(model)) return { branchId };
    const filters: DataObject[] = this.warehouseRelations(model).map((relation) => ({ [relation.name]: { branchId } }));
    for (const relation of PrismaService.BRANCH_PARENTS[model] ?? []) {
      const field = this.model(model)?.fields.find((f) => f.kind === 'object' && f.name === relation);
      const inner = field ? this.branchWhere(field.type, branchId, depth + 1) : null;
      if (inner) filters.push({ [relation]: inner });
    }
    if (filters.length === 0) return null;
    return filters.length === 1 ? filters[0] : { OR: filters };
  }

  /** Combines an existing where with the branch predicate without dropping either side. */
  private mergeWhere(base: DataObject, branch: DataObject | null): DataObject {
    return branch ? { AND: [base, branch] } : base;
  }

  /** A branch-owned record (warehouse, cashbox, journal entry, payroll run, employee) created by a branch user belongs to that branch. */
  private stampBranchCreate(data: unknown, model: string, branchId: string): void {
    if (!this.hasOwnBranch(model)) return;
    for (const row of asObjects(data)) {
      if (row.branchId === undefined) row.branchId = branchId;
    }
  }

  /** Rejects a write that references a warehouse outside the actor's organization or branch. */
  private async assertBranchWrites(model: string, data: unknown, branchId: string, orgId: string): Promise<void> {
    if (model === 'Branch') throw new ForbiddenException('Branch-scoped users cannot create or modify branches');
    const ids = new Set<string>();
    this.collectWarehouseIds(model, data, ids);
    if (ids.size > 0) {
      const rows = await this.$queryRaw<{ id: string; branchId: string | null }[]>`
        SELECT "id", "branchId" FROM "Warehouse"
        WHERE "id" IN (${Prisma.join([...ids])}) AND "organizationId" = ${orgId}`;
      if (rows.length !== ids.size) throw new ForbiddenException('A warehouse in this request belongs to another organization');
      if (model === 'StockTransfer') {
        // A transfer may end in another branch, but it must start in the actor's branch.
        const sources = new Set<string>();
        this.collectScalar(data, 'fromWarehouseId', sources);
        for (const id of sources) {
          const row = rows.find((r) => r.id === id);
          if (!row || row.branchId !== branchId) throw new ForbiddenException('A stock transfer must start from your branch');
        }
      } else if (rows.some((r) => r.branchId !== branchId)) {
        throw new ForbiddenException('A warehouse in this request belongs to another branch');
      }
    }
    await this.assertFinancialAccountWrites(model, data, branchId, orgId);
    if (this.hasOwnBranch(model)) {
      for (const row of asObjects(data)) {
        if (typeof row.branchId === 'string' && row.branchId !== branchId) {
          throw new ForbiddenException('A record can only belong to your branch');
        }
      }
    }
  }

  /** A treasury document may only touch cashboxes of the actor's branch; a transfer may end in another branch. */
  private async assertFinancialAccountWrites(model: string, data: unknown, branchId: string, orgId: string): Promise<void> {
    const own = new Set<string>();
    const destinations = new Set<string>();
    const scalars = (this.model(model)?.fields ?? [])
      .filter((f) => f.kind === 'scalar' && f.name.toLowerCase().endsWith('financialaccountid'))
      .map((f) => f.name);
    for (const row of asObjects(data)) {
      for (const name of scalars) {
        const value = row[name];
        if (typeof value !== 'string') continue;
        (model === 'Voucher' && name === 'toFinancialAccountId' ? destinations : own).add(value);
      }
    }
    const ids = [...own, ...destinations];
    if (ids.length === 0) return;
    const rows = await this.$queryRaw<{ id: string; branchId: string | null }[]>`
      SELECT "id", "branchId" FROM "FinancialAccount"
      WHERE "id" IN (${Prisma.join(ids)}) AND "organizationId" = ${orgId}`;
    if (rows.length !== new Set(ids).size) throw new ForbiddenException('A cashbox in this request belongs to another organization');
    for (const id of own) {
      if (rows.find((r) => r.id === id)?.branchId !== branchId) {
        throw new ForbiddenException('A cashbox in this request belongs to another branch');
      }
    }
  }

  private collectScalar(data: unknown, field: string, out: Set<string>): void {
    for (const row of asObjects(data)) {
      const value = row[field];
      if (typeof value === 'string') out.add(value);
    }
  }

  /** Collects every warehouse id referenced by a (possibly nested) write payload. */
  private collectWarehouseIds(model: string, data: unknown, out: Set<string>, depth = 0): void {
    if (depth > MAX_RELATION_DEPTH || !data || typeof data !== 'object') return;
    const definition = this.model(model);
    if (!definition) return;
    const warehouseScalars = new Set(
      this.warehouseRelations(model).flatMap((relation) => relation.relationFromFields ?? []),
    );
    for (const row of asObjects(data)) {
      for (const scalar of warehouseScalars) {
        const value = row[scalar];
        if (typeof value === 'string') out.add(value);
      }
      for (const [field, value] of Object.entries(row)) {
        const relation = definition.fields.find((f) => f.kind === 'object' && f.name === field);
        if (!relation || !value || typeof value !== 'object') continue;
        const isWarehouseRelation = (relation.relationFromFields ?? []).some((from) =>
          from.toLowerCase().endsWith('warehouseid'),
        );
        for (const operation of asObjects(value)) {
          if (isWarehouseRelation) {
            const connect = asObjects(operation.connect)[0];
            if (typeof connect?.id === 'string') out.add(connect.id);
            const set = asObjects(operation.set)[0];
            if (typeof set?.id === 'string') out.add(set.id);
          }
          this.collectWarehouseIds(relation.type, operation.create, out, depth + 1);
          this.collectWarehouseIds(relation.type, (operation.createMany as DataObject | undefined)?.data, out, depth + 1);
          this.collectWarehouseIds(
            relation.type,
            (operation.createManyAndReturn as DataObject | undefined)?.data,
            out,
            depth + 1,
          );
          for (const item of asObjects(operation.connectOrCreate)) {
            this.collectWarehouseIds(relation.type, item.create, out, depth + 1);
          }
          for (const item of asObjects(operation.upsert)) {
            this.collectWarehouseIds(relation.type, item.create, out, depth + 1);
            this.collectWarehouseIds(relation.type, item.update, out, depth + 1);
          }
          this.collectWarehouseIds(relation.type, operation.update, out, depth + 1);
        }
      }
    }
  }

  /** Tenant id for raw SQL queries that cannot go through the middleware. Null means explicit bypass. */
  async tenantId(): Promise<string | null> {
    const ctx = tenantStorage.getStore();
    if (ctx?.bypass) return null;
    return ctx?.organizationId ?? (await this.defaultOrgId());
  }

  /**
   * Account ids whose organization-level opening balance (Account.openingDebit/openingCredit) a request may see.
   * Null means no restriction. A branch user only sees the openings of their own branch's cashbox and bank accounts;
   * shared accounts would otherwise show the whole organization's opening plus this branch's movements only.
   */
  async openingAccountIds(): Promise<Set<string> | null> {
    if (!this.branchId()) return null;
    const accounts = await this.financialAccount.findMany({ select: { glAccountId: true } });
    return new Set(accounts.map((a) => a.glAccountId));
  }

  /** Branch id for raw SQL queries that cannot go through the middleware. Null means every branch. */
  branchId(): string | null {
    const ctx = tenantStorage.getStore();
    if (!ctx || ctx.bypass) return null;
    return ctx.branchId ?? null;
  }

  /** Background jobs and seed scripts run without a request context; they use the default organization. */
  private async defaultOrgId(): Promise<string | null> {
    if (this.cachedDefaultOrgId !== undefined) return this.cachedDefaultOrgId;
    try {
      const rows = await this.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Organization" WHERE "slug" = 'default' LIMIT 1`;
      this.cachedDefaultOrgId = rows[0]?.id ?? null;
    } catch {
      this.cachedDefaultOrgId = null;
    }
    return this.cachedDefaultOrgId;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
