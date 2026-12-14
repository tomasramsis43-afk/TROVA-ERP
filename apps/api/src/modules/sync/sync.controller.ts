import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { OpenChargesQueryDto } from '../parties/dto/party.dto';
import { PushDto } from './dto/sync.dto';
import { PullQueryDto } from './dto/pull-query.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import { RepReportService } from './rep-report.service';
import { SnapshotService } from './snapshot.service';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
// Offline reps upload queued batches as soon as they reconnect, so sync has its own tier (per user/device, with
// concurrency caps on the heavy push/pull calls) instead of the global default limit.
@RateLimit('sync', 'sync')
@Controller('sync')
export class SyncController {
  constructor(
    private readonly sync: SyncService,
    private readonly snapshot: SnapshotService,
    private readonly reports: RepReportService,
  ) {}

  /** Idempotent batch upload of offline operations; always answers 200 with a per-operation result. */
  @Post('push')
  @RateLimit('sync', 'push')
  @HttpCode(200)
  @RequirePermissions('sales:create')
  push(@Body() dto: PushDto, @CurrentUser() user: AuthUser) {
    return this.sync.push(dto, user);
  }

  @Get('pull')
  @RateLimit('sync', 'pull')
  @RequirePermissions('sales:view')
  pull(@CurrentUser() user: AuthUser, @Query() q: PullQueryDto) {
    return this.snapshot.pull(user.id, q.productsSince);
  }

  /** Online only: the statement, balance and aging of one of the representative's customers. */
  @Get('customers/:id/statement')
  @RequirePermissions('sales:view')
  statement(@Param('id', ParseUUIDPipe) id: string, @Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.customerStatement(user.id, id, q.from, q.to);
  }

  /** Online only: what is still open on one of the representative's customers, and how a payment would be spread over it. */
  @Get('customers/:id/open-charges')
  @RequirePermissions('sales:view')
  openCharges(@Param('id', ParseUUIDPipe) id: string, @Query() q: OpenChargesQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.customerOpenCharges(user.id, id, q.amount);
  }

  /** Online only: the representative's own sales, collections, expenses, commission and visits for a date range. */
  @Get('me/report')
  @RequirePermissions('sales:view')
  myReport(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.myReport(user.id, q.from, q.to);
  }
}
