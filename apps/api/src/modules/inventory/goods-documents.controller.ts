import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { parsePage } from '../../common/utils/pagination';
import {
  CancelGoodsDocumentDto,
  CreateGoodsIssueDto,
  CreateGoodsReceiptDto,
  SetGoodsLinesDto,
} from './dto/goods-documents.dto';
import { GoodsDocumentsService } from './goods-documents.service';

@ApiTags('inventory-goods')
@ApiBearerAuth()
@Controller('inventory')
export class GoodsDocumentsController {
  constructor(private readonly goods: GoodsDocumentsService) {}

  /* ---- Receipts ---- */

  @Get('goods-receipts')
  @RequirePermissions('inventory:view')
  listReceipts(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
  ) {
    return this.goods.listReceipts(parsePage(page, pageSize, 20, 100), { warehouseId, status });
  }

  @Get('goods-receipts/:id')
  @RequirePermissions('inventory:view')
  getReceipt(@Param('id', ParseUUIDPipe) id: string) {
    return this.goods.getReceipt(id);
  }

  @Post('goods-receipts')
  @RequirePermissions('inventory:create')
  createReceipt(@Body() dto: CreateGoodsReceiptDto, @CurrentUser() u: AuthUser) {
    return this.goods.createReceipt(dto, u.id);
  }

  @Put('goods-receipts/:id/lines')
  @RequirePermissions('inventory:update')
  setReceiptLines(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetGoodsLinesDto, @CurrentUser() u: AuthUser) {
    return this.goods.setReceiptLines(id, dto, u.id);
  }

  @Post('goods-receipts/:id/approve')
  @RequirePermissions('inventory:approve')
  approveReceipt(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.goods.approveReceipt(id, u.id);
  }

  @Post('goods-receipts/:id/post')
  @RequirePermissions('inventory:approve')
  postReceipt(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.goods.postReceipt(id, u.id);
  }

  @Post('goods-receipts/:id/cancel')
  @RequirePermissions('inventory:cancel')
  cancelReceipt(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelGoodsDocumentDto, @CurrentUser() u: AuthUser) {
    return this.goods.cancelReceipt(id, dto, u.id);
  }

  /* ---- Issues ---- */

  @Get('goods-issues')
  @RequirePermissions('inventory:view')
  listIssues(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
  ) {
    return this.goods.listIssues(parsePage(page, pageSize, 20, 100), { warehouseId, status });
  }

  @Get('goods-issues/:id')
  @RequirePermissions('inventory:view')
  getIssue(@Param('id', ParseUUIDPipe) id: string) {
    return this.goods.getIssue(id);
  }

  @Post('goods-issues')
  @RequirePermissions('inventory:create')
  createIssue(@Body() dto: CreateGoodsIssueDto, @CurrentUser() u: AuthUser) {
    return this.goods.createIssue(dto, u.id);
  }

  @Put('goods-issues/:id/lines')
  @RequirePermissions('inventory:update')
  setIssueLines(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetGoodsLinesDto, @CurrentUser() u: AuthUser) {
    return this.goods.setIssueLines(id, dto, u.id);
  }

  @Post('goods-issues/:id/approve')
  @RequirePermissions('inventory:approve')
  approveIssue(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.goods.approveIssue(id, u.id);
  }

  @Post('goods-issues/:id/post')
  @RequirePermissions('inventory:approve')
  postIssue(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) {
    return this.goods.postIssue(id, u.id);
  }

  @Post('goods-issues/:id/cancel')
  @RequirePermissions('inventory:cancel')
  cancelIssue(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelGoodsDocumentDto, @CurrentUser() u: AuthUser) {
    return this.goods.cancelIssue(id, dto, u.id);
  }
}
