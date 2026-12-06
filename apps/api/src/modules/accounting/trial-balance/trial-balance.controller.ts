import {
  Controller,
  Get,
  Param,
  Query,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';

import {
  OrganizationParam,
  RequiredPermissions,
} from '../../../common/access/access.decorator.js';

import { AuthGuard } from '../../../common/guards/auth.guard.js';

import { PermissionsGuard } from '../../../common/guards/permissions.guard.js';

import { TrialBalanceService } from './trial-balance.service.js';

@Controller('organizations/:organizationId/trial-balance')
@OrganizationParam('organizationId')
@UseGuards(AuthGuard, PermissionsGuard)
export class TrialBalanceController {
  constructor(
    private readonly trialBalance: TrialBalanceService,
  ) {}

  @Get()
  @RequiredPermissions('journals.read')
  list(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Query('fiscalPeriodId')
    fiscalPeriodId: unknown,
  ) {
    return this.trialBalance.list(
      organizationId,
      fiscalPeriodId,
    );
  }
}
