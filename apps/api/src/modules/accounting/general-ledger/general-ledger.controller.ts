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

import { GeneralLedgerService } from './general-ledger.service.js';

@Controller('organizations/:organizationId/ledger')
@OrganizationParam('organizationId')
@UseGuards(AuthGuard, PermissionsGuard)
export class GeneralLedgerController {
  constructor(
    private readonly ledger: GeneralLedgerService,
  ) {}

  @Get()
  @RequiredPermissions('journals.read')
  list(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Query('fiscalPeriodId')
    fiscalPeriodId: unknown,

    @Query('accountId')
    accountId?: unknown,

    @Query('page')
    page?: unknown,
  ) {
    return this.ledger.list(
      organizationId,
      fiscalPeriodId,
      accountId,
      page,
    );
  }
}
