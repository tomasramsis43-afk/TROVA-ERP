import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AnyAuthenticated, AuthUser, CurrentUser } from '../../common/decorators/auth.decorators';
import { SearchService } from './search.service';

@ApiTags('search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Quick search across customers, suppliers, products and invoice numbers; groups are filtered by the caller's view permissions. */
  @Get()
  @AnyAuthenticated()
  find(@Query('q') q: string | undefined, @Query('limit') limit: string | undefined, @CurrentUser() user: AuthUser) {
    return this.search.search(q, limit, user);
  }
}
