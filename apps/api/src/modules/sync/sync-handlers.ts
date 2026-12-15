import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsNumber, Max, Min, ValidateNested } from 'class-validator';
import { IsEnum, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, validate } from 'class-validator';
import { AuthUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { StockCountsService } from '../inventory/stock-counts.service';
import { CountLineDto } from '../inventory/dto/stock-count.dto';
import { ContractsService } from '../contracts/contracts.service';
import { ContractKindDto, ContractOriginDto, CreateContractDto } from '../contracts/dto/contracts.dto';
import { FiltersService } from '../filters/filters.service';
import { servedCustomerWhere } from '../../common/rep-scope';
import { businessToday } from '../visit-plans/visit-plans.service';
import { PartiesService } from '../parties/parties.service';
import { LogVisitDto, VisitOutcomeDto } from '../routes/dto/routes.dto';
import { RoutesService } from '../routes/routes.service';
import { CreateSalesInvoiceDto, CreateSalesReturnDto } from '../sales/dto/sales.dto';
import { SalesService } from '../sales/sales.service';
import { VoucherTypeDto } from '../treasury/dto/treasury.dto';
import { ExpenseCategoryDto } from '../vehicles/dto/vehicles.dto';
import { VehiclesService } from '../vehicles/vehicles.service';
import { VouchersService } from '../treasury/vouchers.service';
import { SyncOpType } from './dto/sync.dto';

export interface RepContext {
  repId: string;
  repCode: string;
  routeId: string | null;
  vehicleId: string;
  vanWarehouseId: string;
  custodyAccountId: string;
}

class CollectionPayload {
  @IsUUID()
  customerId!: string;

  @Matches(/^\d{1,16}(\.\d{1,2})?$/)
  amount!: string;

  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

class ContractCollectionPayload {
  @IsUUID()
  contractId!: string;

  @Matches(/^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,2})?$/)
  amount!: string;

  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

class ContractVisitPayload {
  @IsUUID()
  visitId!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  doneAt!: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

class FilterChangePayload {
  @IsUUID()
  filterId!: string;

  @IsISO8601({ strict: true })
  changedAt!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ArrayUnique()
  @IsInt({ each: true }) @Min(1, { each: true })
  stageNos!: number[];

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

class ContractSignLine {
  @IsUUID()
  productId!: string;

  @Matches(/^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,4})?$/)
  quantity!: string;
}

/** A contract signed on the phone. The price is always the customer's own price: the phone cannot change it. */
class ContractSignPayload {
  @IsEnum(ContractKindDto)
  kind!: ContractKindDto;

  @IsUUID()
  customerId!: string;

  @Matches(DAY)
  contractDate!: string;

  @IsInt() @Min(1) @Max(120)
  months!: number;

  @IsOptional() @Matches(DAY)
  firstDueDate?: string;

  @IsOptional() @Matches(/^\d{1,16}(\.\d{1,2})?$/)
  downPayment?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  // DEVICE_SALE
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ValidateNested({ each: true }) @Type(() => ContractSignLine)
  lines?: ContractSignLine[];

  @IsOptional() @IsUUID()
  installFilterModelId?: string;

  // MAINTENANCE
  @IsOptional() @Matches(/^(?!0+(\.0+)?$)\d{1,16}(\.\d{1,2})?$/)
  totalValue?: string;

  @IsOptional() @IsUUID()
  customerFilterId?: string;
}

class FilterRemovePayload {
  @IsUUID()
  filterId!: string;
}

class FilterInstallPayload {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  filterModelId!: string;

  @Matches(DAY)
  installedAt!: string;

  @IsOptional() @IsString() @MaxLength(60)
  serialNo?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

class ExpensePayload {
  @IsEnum(ExpenseCategoryDto)
  category!: ExpenseCategoryDto;

  @IsISO8601({ strict: true })
  date!: string;

  @Matches(/^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,2})?$/)
  amount!: string;

  @IsOptional() @IsString() @MaxLength(300)
  description?: string;
}

class VisitPayload {
  @IsUUID()
  customerId!: string;

  @IsEnum(VisitOutcomeDto)
  outcome!: VisitOutcomeDto;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/)
  visitDate?: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

class NewCustomerPayload {
  @IsString() @MinLength(1) @MaxLength(200)
  nameAr!: string;

  @IsOptional() @IsString() @MaxLength(200)
  nameEn?: string;

  @IsOptional() @IsString() @MaxLength(60)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(300)
  address?: string;

  /** Where the technician stood when adding the customer; both or neither. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-90) @Max(90)
  latitude?: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 7 }) @Min(-180) @Max(180)
  longitude?: number;
}

class CustomerLocationPayload {
  @IsUUID()
  customerId!: string;

  @IsNumber({ maxDecimalPlaces: 7 }) @Min(-90) @Max(90)
  latitude!: number;

  @IsNumber({ maxDecimalPlaces: 7 }) @Min(-180) @Max(180)
  longitude!: number;
}

class StocktakePayload {
  @IsISO8601({ strict: true })
  date!: string;

  @IsOptional() @IsString() @MaxLength(300)
  note?: string;

  /** Physical quantities in BASE units. The warehouse is always the representative's own van. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000)
  @ValidateNested({ each: true }) @Type(() => CountLineDto)
  lines!: CountLineDto[];
}

async function parse<T extends object>(cls: new () => T, payload: Record<string, unknown>): Promise<T> {
  const instance = plainToInstance(cls, payload);
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) {
    throw new BadRequestException(errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`).join('; '));
  }
  return instance;
}

/**
 * Executes one offline operation through the same services the online API uses.
 * The server, not the device, decides who the representative is and which warehouse and
 * custody account are used, so a modified client cannot sell from another van or collect into another custody.
 * The operation id is the idempotency key of the resulting document.
 */
export class SyncHandlers {
  constructor(
    private readonly sales: SalesService,
    private readonly vouchers: VouchersService,
    private readonly vehicles: VehiclesService,
    private readonly routes: RoutesService,
    private readonly parties: PartiesService,
    private readonly prisma: PrismaService,
    private readonly stockCounts: StockCountsService,
    private readonly contracts: ContractsService,
    private readonly filters: FiltersService,
  ) {}

  /** Field operations on a customer are allowed only for customers the technician serves (assigned, on route, or on today's plan). */
  private async assertServes(rep: RepContext, customerId: string): Promise<void> {
    const served = await servedCustomerWhere(this.prisma, { restricted: true, repId: rep.repId, routeId: rep.routeId, warehouseId: rep.vanWarehouseId }, businessToday());
    if (!(await this.prisma.customer.count({ where: { AND: [{ id: customerId }, served] } }))) {
      throw new BadRequestException('You do not serve this customer');
    }
  }

  async run(type: SyncOpType, opId: string, payload: Record<string, unknown>, rep: RepContext, user: AuthUser): Promise<string> {
    const key = `sync:${opId}`;
    switch (type) {
      case SyncOpType.SALE: {
        const dto = await parse(CreateSalesInvoiceDto, { ...payload, idempotencyKey: key, warehouseId: rep.vanWarehouseId, representativeId: rep.repId });
        return (await this.sales.createInvoice(dto, user)).id;
      }
      case SyncOpType.RETURN: {
        // A field return normally names no original invoice. It is kept, but marked in the note so management
        // can find and review these returns (they bypass the sales:approve_return step of the online API).
        const rawNote = typeof payload.note === 'string' ? payload.note : '';
        const note = payload.originalInvoiceId ? rawNote : `[RETURN-WITHOUT-INVOICE] ${rawNote}`.trim().slice(0, 500);
        const dto = await parse(CreateSalesReturnDto, { ...payload, ...(note ? { note } : {}), idempotencyKey: key, warehouseId: rep.vanWarehouseId, representativeId: rep.repId });
        return (await this.sales.createReturn(dto, user)).id;
      }
      case SyncOpType.COLLECTION: {
        const p = await parse(CollectionPayload, payload);
        const v = await this.vouchers.create(
          {
            idempotencyKey: key,
            type: VoucherTypeDto.RECEIPT,
            date: p.date,
            amount: p.amount,
            financialAccountId: rep.custodyAccountId,
            partyType: 'CUSTOMER',
            partyId: p.customerId,
            description: p.note ?? 'Field collection',
            representativeId: rep.repId,
          },
          user.id,
        );
        return v.id;
      }
      case SyncOpType.EXPENSE: {
        // Paid from the representative's own custody for the representative's own vehicle; the device cannot choose either.
        const p = await parse(ExpensePayload, payload);
        const v = await this.vehicles.recordExpense(
          rep.vehicleId,
          { idempotencyKey: key, category: p.category, date: p.date, amount: p.amount, financialAccountId: rep.custodyAccountId, description: p.description },
          user.id,
        );
        return v.id;
      }
      case SyncOpType.VISIT: {
        const p = await parse(VisitPayload, payload);
        const dto = Object.assign(new LogVisitDto(), { customerId: p.customerId, outcome: p.outcome, visitDate: p.visitDate, note: p.note, representativeId: rep.repId });
        return (await this.routes.logVisit(dto, user.id)).id;
      }
      case SyncOpType.STOCKTAKE: {
        // Opens (or resumes) a DRAFT count on the rep's own van and fills it in. It never adjusts stock: management approves it.
        // The marker in the note makes a replay find the count it already created instead of failing on "open count exists".
        const p = await parse(StocktakePayload, payload);
        const ids = p.lines.map((l) => l.productId);
        if (new Set(ids).size !== ids.length) throw new BadRequestException('Duplicate product in the count lines');
        const marker = `[sync:${opId}]`;
        const existing = await this.prisma.stockCount.findFirst({ where: { warehouseId: rep.vanWarehouseId, note: { contains: marker } }, select: { id: true, status: true } });
        if (existing && existing.status !== 'DRAFT') return existing.id;
        const id =
          existing?.id ??
          (await this.stockCounts.create({ warehouseId: rep.vanWarehouseId, countDate: p.date, productIds: ids, note: `${p.note ?? 'Van stocktake'} ${marker}`.slice(0, 500) }, user.id)).id;
        await this.stockCounts.setCounts(id, { lines: p.lines }, user.id);
        return id;
      }
      case SyncOpType.CONTRACT_COLLECTION: {
        // Always into the technician's own custody; the contract service checks the contract is one of their customers'.
        const p = await parse(ContractCollectionPayload, payload);
        await this.contracts.collect(
          p.contractId,
          { idempotencyKey: key, date: p.date, amount: p.amount, financialAccountId: rep.custodyAccountId, representativeId: rep.repId, note: p.note },
          user,
        );
        const v = await this.prisma.voucher.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
        return v?.id ?? p.contractId;
      }
      case SyncOpType.CONTRACT_VISIT: {
        const p = await parse(ContractVisitPayload, payload);
        await this.contracts.completeVisit(p.visitId, { doneAt: p.doneAt, representativeId: rep.repId, note: p.note }, user);
        return p.visitId;
      }
      case SyncOpType.FILTER_CHANGE: {
        // Only for a customer the technician serves, and always recorded as theirs.
        const p = await parse(FilterChangePayload, payload);
        const unit = await this.prisma.customerFilter.findUnique({ where: { id: p.filterId }, select: { customerId: true } });
        if (!unit) throw new BadRequestException('Filter not found');
        const served = await servedCustomerWhere(this.prisma, { restricted: true, repId: rep.repId, routeId: rep.routeId, warehouseId: rep.vanWarehouseId }, businessToday());
        if (!(await this.prisma.customer.count({ where: { AND: [{ id: unit.customerId }, served] } }))) {
          throw new BadRequestException("This filter belongs to a customer you do not serve");
        }
        await this.filters.recordChange(
          p.filterId,
          { changedAt: p.changedAt, stageNos: p.stageNos, representativeId: rep.repId, note: p.note },
          user.id,
        );
        return p.filterId;
      }
      case SyncOpType.CONTRACT_SIGN: {
        // Always the technician's own contract: their van supplies the device, their custody takes the down payment,
        // and the commission rate is the company default. The operation id is the contract's idempotency key.
        const p = await parse(ContractSignPayload, payload);
        await this.assertServes(rep, p.customerId);
        if (p.contractDate > businessToday().toISOString().slice(0, 10)) throw new BadRequestException('A contract cannot be dated in the future');
        const down = Number(p.downPayment ?? '0') > 0 ? p.downPayment : undefined;
        const dto = await parse(CreateContractDto, {
          idempotencyKey: key,
          kind: p.kind,
          customerId: p.customerId,
          origin: ContractOriginDto.TECHNICIAN,
          originRepresentativeId: rep.repId,
          contractDate: p.contractDate,
          months: p.months,
          ...(p.firstDueDate ? { firstDueDate: p.firstDueDate } : {}),
          ...(down ? { downPayment: down, downPaymentAccountId: rep.custodyAccountId } : {}),
          ...(p.note?.trim() ? { note: p.note.trim() } : {}),
          // Everything the phone sent goes through, so the contract service refuses a device sale with a maintenance value
          // (or the reverse) instead of quietly dropping it. Only the van is added, for a device sale.
          ...(p.kind === ContractKindDto.DEVICE_SALE ? { warehouseId: rep.vanWarehouseId } : {}),
          ...(p.lines ? { lines: p.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })) } : {}),
          ...(p.installFilterModelId ? { installFilterModelId: p.installFilterModelId } : {}),
          ...(p.totalValue ? { totalValue: p.totalValue } : {}),
          ...(p.customerFilterId ? { customerFilterId: p.customerFilterId } : {}),
        });
        return (await this.contracts.create(dto, user)).id;
      }
      case SyncOpType.FILTER_INSTALL: {
        const p = await parse(FilterInstallPayload, payload);
        await this.assertServes(rep, p.customerId);
        const unit = await this.filters.createUnit(
          { customerId: p.customerId, filterModelId: p.filterModelId, installedAt: p.installedAt, serialNo: p.serialNo, note: p.note },
          user.id,
        );
        return unit.id;
      }
      case SyncOpType.FILTER_REMOVE: {
        // Only on a customer the technician serves; removing an already removed filter changes nothing.
        const p = await parse(FilterRemovePayload, payload);
        const unit = await this.prisma.customerFilter.findUnique({ where: { id: p.filterId }, select: { customerId: true } });
        if (!unit) throw new BadRequestException('Filter not found');
        await this.assertServes(rep, unit.customerId);
        await this.filters.updateUnit(p.filterId, { removed: true }, user.id);
        return p.filterId;
      }
      case SyncOpType.CUSTOMER_LOCATION: {
        // Any technician who serves the customer may (re)record where it is: a new representative taking over fixes a stale pin.
        const p = await parse(CustomerLocationPayload, payload);
        await this.assertServes(rep, p.customerId);
        await this.parties.setCustomerLocation(p.customerId, p.latitude, p.longitude, user.id);
        return p.customerId;
      }
      case SyncOpType.CUSTOMER: {
        // The code is derived from the operation id, so a replay finds the customer it already created instead of failing.
        const p = await parse(NewCustomerPayload, payload);
        const code = `${rep.repCode}-${opId.replace(/-/g, '').slice(0, 8)}`.slice(0, 30);
        const existing = await this.prisma.customer.findUnique({ where: { code }, select: { id: true } });
        if (existing) return existing.id;
        const c = await this.parties.createCustomer(
          { code, nameAr: p.nameAr.trim(), nameEn: p.nameEn?.trim() || undefined, phone: p.phone?.trim() || undefined, address: p.address?.trim() || undefined, representativeId: rep.repId, routeId: rep.routeId ?? undefined, ...(p.latitude !== undefined || p.longitude !== undefined ? { latitude: p.latitude, longitude: p.longitude } : {}) },
          user.id,
        );
        return c.id;
      }
    }
  }
}
