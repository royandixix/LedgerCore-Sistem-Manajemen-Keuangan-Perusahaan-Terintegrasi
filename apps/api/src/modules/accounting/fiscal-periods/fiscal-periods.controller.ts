import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import {
  OrganizationParam,
  RequiredPermissions,
} from '../../../common/access/access.decorator.js';

import {
  AuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/auth.guard.js';

import { PermissionsGuard } from '../../../common/guards/permissions.guard.js';
import { FiscalPeriodsService } from './fiscal-periods.service.js';

@Controller('organizations/:organizationId/fiscal-periods')
@OrganizationParam('organizationId')
@UseGuards(AuthGuard, PermissionsGuard)
export class FiscalPeriodsController {
  constructor(
    private readonly periods: FiscalPeriodsService,
  ) {}

  @Get()
  @RequiredPermissions('fiscal-periods.read')
  list(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
  ) {
    return this.periods.list(organizationId);
  }

  @Get(':id')
  @RequiredPermissions('fiscal-periods.read')
  get(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.periods.get(organizationId, id);
  }

  @Post()
  @RequiredPermissions('fiscal-periods.manage')
  create(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
    @Body() body: unknown,
  ) {
    return this.periods.create(organizationId, body);
  }

  @Patch(':id')
  @RequiredPermissions('fiscal-periods.manage')
  update(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body() body: unknown,
  ) {
    return this.periods.update(organizationId, id, body);
  }

  @Patch(':id/close')
  @RequiredPermissions('fiscal-periods.close')
  close(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const user = request.ledgerUser;

    if (!user) {
      throw new UnauthorizedException(
        'Identitas pengguna tidak ditemukan.',
      );
    }

    return this.periods.close(
      organizationId,
      id,
      user.id,
    );
  }
}
