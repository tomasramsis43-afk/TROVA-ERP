import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorators';
import { AnomaliesService } from './anomalies.service';
import { AnomaliesQueryDto } from './dto/anomalies.dto';

@ApiTags('anomalies')
@ApiBearerAuth()
@Controller('anomalies')
export class AnomaliesController {
  constructor(private readonly anomalies: AnomaliesService) {}

  /** Mistakes and suspicious entries found in the chosen period (default: the last 7 days, at most 31). */
  @Get()
  @RequirePermissions('reports:view')
  @RateLimit('report', 'anomalies')
  review(@Query() q: AnomaliesQueryDto, @CurrentUser() user: AuthUser) {
    return this.anomalies.review(user, q);
  }
}
