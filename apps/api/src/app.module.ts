import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { InfraModule } from './infra/infra.module';
import { HttpOutcomeMiddleware } from './common/observability/http-outcome.middleware';
import { PostAuthRateLimitGuard, PreAuthRateLimitGuard } from './common/rate-limit/rate-limit.guard';
import { CommonModule } from './common/common.module';
import { RequestLoggingInterceptor } from './common/observability/request-logging.interceptor';
import { RequestContextInterceptor } from './common/observability/request-context.interceptor';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor';
import { CacheInterceptor } from './common/cache/cache.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { ResourceScopeGuard } from './common/guards/resource-scope.guard';
import { PrismaModule } from './database/prisma.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PartiesModule } from './modules/parties/parties.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { HrModule } from './modules/hr/hr.module';
import { SyncModule } from './modules/sync/sync.module';
import { ReportsModule } from './modules/reports/reports.module';
import { CrmModule } from './modules/crm/crm.module';
import { SearchModule } from './modules/search/search.module';
import { RepresentativesModule } from './modules/representatives/representatives.module';
import { RoutesModule } from './modules/routes/routes.module';
import { VisitPlansModule } from './modules/visit-plans/visit-plans.module';
import { FiltersModule } from './modules/filters/filters.module';
import { ContractsModule } from './modules/contracts/contracts.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { SalesModule } from './modules/sales/sales.module';
import { TreasuryModule } from './modules/treasury/treasury.module';
import { WarehousesModule } from './modules/warehouses/warehouses.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { AiModule } from './modules/ai/ai.module';
import { AnomaliesModule } from './modules/anomalies/anomalies.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { EcommerceModule } from './modules/ecommerce/ecommerce.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PortalModule } from './modules/portal/portal.module';
import { EtaModule } from './modules/eta/eta.module';
import { HealthController } from './modules/health/health.controller';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    InfraModule,
    PrismaModule,
    CommonModule,
    AuditModule,
    AuthModule,
    BranchesModule,
    UsersModule,
    AccountingModule,
    CatalogModule,
    WarehousesModule,
    OrganizationsModule,
    AiModule,
    AnomaliesModule,
    AssistantModule,
    EcommerceModule,
    WhatsAppModule,
    NotificationsModule,
    PortalModule,
    EtaModule,
    InventoryModule,
    PartiesModule,
    SalesModule,
    PurchasesModule,
    TreasuryModule,
    RoutesModule,
    VisitPlansModule,
    FiltersModule,
    ContractsModule,
    VehiclesModule,
    RepresentativesModule,
    ReportsModule,
    HrModule,
    SyncModule,
    SearchModule,
    CrmModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: pre-auth limits (IP/account/connection) -> authenticate -> per-user/device/concurrency
    // limits -> resolve the requested resource's tenant/branch scope -> authorize.
    // ResourceScopeGuard must precede PermissionsGuard so an out-of-scope id answers 404,
    // never "403" from a missing module permission (and never leaks that the id exists).
    { provide: APP_GUARD, useClass: PreAuthRateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PostAuthRateLimitGuard },
    { provide: APP_GUARD, useClass: ResourceScopeGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // Request context wraps everything; tenant context must run after the guards so req.user is available.
    { provide: APP_INTERCEPTOR, useClass: RequestContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: CacheInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Observes every response (including guard rejections such as 401/429) for the alert evaluator.
    consumer.apply(HttpOutcomeMiddleware).forRoutes('*');
  }
}
