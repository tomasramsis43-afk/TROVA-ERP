import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { parsePage } from '../../common/utils/pagination';
import { ActivitiesService } from './activities.service';
import { CrmAccessService } from './crm-access.service';
import { CompleteActivityDto, ConvertLeadDto, CreateActivityDto, CreateLeadDto, CreateTicketDto, UpdateLeadDto, UpdateTicketDto } from './dto/crm.dto';
import { LeadsService } from './leads.service';
import { OverviewService } from './overview.service';
import { TicketsService } from './tickets.service';

@ApiTags('crm')
@ApiBearerAuth()
@Controller('crm')
export class CrmController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly leads: LeadsService,
    private readonly activities: ActivitiesService,
    private readonly overview: OverviewService,
    private readonly access: CrmAccessService,
  ) {}

  @Get('summary')
  @RequirePermissions('crm:view')
  summary(@CurrentUser() u: AuthUser, @Query('dayEnd') dayEnd?: string) {
    return this.overview.summary(dayEnd, u);
  }

  @Get('assignees')
  @RequirePermissions('crm:view')
  assignees(@CurrentUser() u: AuthUser) {
    return this.access.assignees(u);
  }

  @Get('inactive-customers')
  @RequirePermissions('crm:view', 'sales:view')
  inactive(@CurrentUser() u: AuthUser, @Query('days') days?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.overview.inactiveCustomers(days, parsePage(page, pageSize), u);
  }

  @Get('customers/:id')
  @RequirePermissions('crm:view', 'customers:view')
  customer(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.overview.customer(id, u);
  }

  @Get('tickets')
  @RequirePermissions('crm:view')
  listTickets(
    @CurrentUser() u: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('type') type?: string,
    @Query('customerId') customerId?: string,
    @Query('overdue') overdue?: string,
    @Query('q') q?: string,
  ) {
    return this.tickets.list(parsePage(page, pageSize), { status, priority, type, customerId, overdue: overdue === 'true', q: q?.trim() || undefined }, u);
  }

  @Get('tickets/:id')
  @RequirePermissions('crm:view')
  ticket(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.tickets.get(id, u);
  }

  @Post('tickets')
  @RequirePermissions('crm:create')
  createTicket(@Body() dto: CreateTicketDto, @CurrentUser() u: AuthUser) {
    return this.tickets.create(dto, u);
  }

  @Patch('tickets/:id')
  @RequirePermissions('crm:update')
  updateTicket(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto, @CurrentUser() u: AuthUser) {
    return this.tickets.update(id, dto, u);
  }

  @Get('leads')
  @RequirePermissions('crm:view')
  listLeads(@CurrentUser() u: AuthUser, @Query('page') page?: string, @Query('pageSize') pageSize?: string, @Query('stage') stage?: string, @Query('q') q?: string) {
    return this.leads.list(parsePage(page, pageSize), { stage, q: q?.trim() || undefined }, u);
  }

  @Post('leads')
  @RequirePermissions('crm:create')
  createLead(@Body() dto: CreateLeadDto, @CurrentUser() u: AuthUser) {
    return this.leads.create(dto, u);
  }

  @Patch('leads/:id')
  @RequirePermissions('crm:update')
  updateLead(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto, @CurrentUser() u: AuthUser) {
    return this.leads.update(id, dto, u);
  }

  @Post('leads/:id/convert')
  @RequirePermissions('crm:update', 'customers:create')
  convertLead(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertLeadDto, @CurrentUser() u: AuthUser) {
    return this.leads.convert(id, dto, u);
  }

  @Get('activities')
  @RequirePermissions('crm:view')
  listActivities(
    @CurrentUser() u: AuthUser,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('view') view?: string,
    @Query('dayEnd') dayEnd?: string,
    @Query('customerId') customerId?: string,
    @Query('leadId') leadId?: string,
    @Query('mine') mine?: string,
  ) {
    return this.activities.list(parsePage(page, pageSize), { view, dayEnd, customerId, leadId, mine: mine === 'true' }, u);
  }

  @Post('activities')
  @RequirePermissions('crm:create')
  createActivity(@Body() dto: CreateActivityDto, @CurrentUser() u: AuthUser) {
    return this.activities.create(dto, u);
  }

  @Post('activities/:id/complete')
  @RequirePermissions('crm:update')
  completeActivity(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteActivityDto, @CurrentUser() u: AuthUser) {
    return this.activities.complete(id, dto, u);
  }
}
