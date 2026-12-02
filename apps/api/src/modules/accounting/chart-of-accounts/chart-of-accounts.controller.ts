import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  OrganizationParam,
  RequiredPermissions,
} from '../../../common/access/access.decorator.js';
import { AuthGuard } from '../../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../../common/guards/permissions.guard.js';
import { ChartOfAccountsService } from './chart-of-accounts.service.js';

@Controller('organizations/:organizationId/accounts')
@OrganizationParam('organizationId')
@UseGuards(AuthGuard, PermissionsGuard)
export class ChartOfAccountsController {
  constructor(
    private readonly accounts: ChartOfAccountsService,
  ) {}

  @Get()
  @RequiredPermissions('accounts.read')
  list(@Param('organizationId') organizationId: string) {
    return this.accounts.list(organizationId);
  }

  @Get(':id')
  @RequiredPermissions('accounts.read')
  get(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
  ) {
    return this.accounts.get(organizationId, id);
  }

  @Post()
  @RequiredPermissions('accounts.manage')
  create(
    @Param('organizationId') organizationId: string,
    @Body() body: unknown,
  ) {
    return this.accounts.create(organizationId, body);
  }

  @Patch(':id')
  @RequiredPermissions('accounts.manage')
  update(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.update(organizationId, id, body);
  }

  @Patch(':id/deactivate')
  @RequiredPermissions('accounts.manage')
  deactivate(
    @Param('organizationId') organizationId: string,
    @Param('id') id: string,
  ) {
    return this.accounts.deactivate(organizationId, id);
  }
}
