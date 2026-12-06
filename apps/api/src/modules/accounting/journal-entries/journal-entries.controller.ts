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

import {
  PermissionsGuard,
} from '../../../common/guards/permissions.guard.js';

import {
  JournalEntriesService,
} from './journal-entries.service.js';

@Controller('organizations/:organizationId/journals')
@OrganizationParam('organizationId')
@UseGuards(AuthGuard, PermissionsGuard)
export class JournalEntriesController {
  constructor(
    private readonly journals: JournalEntriesService,
  ) {}

  @Get()
  @RequiredPermissions('journals.read')
  list(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,
  ) {
    return this.journals.list(organizationId);
  }

  @Get(':id')
  @RequiredPermissions('journals.read')
  get(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Param('id', ParseUUIDPipe)
    id: string,
  ) {
    return this.journals.get(organizationId, id);
  }

  @Post()
  @RequiredPermissions('journals.manage')
  create(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const user = request.ledgerUser;

    if (!user) {
      throw new UnauthorizedException(
        'Identitas pengguna tidak ditemukan.',
      );
    }

    return this.journals.create(
      organizationId,
      user.id,
      body,
    );
  }

  @Patch(':id')
  @RequiredPermissions('journals.manage')
  update(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Param('id', ParseUUIDPipe)
    id: string,

    @Body()
    body: unknown,
  ) {
    return this.journals.update(
      organizationId,
      id,
      body,
    );
  }

  @Patch(':id/post')
  @RequiredPermissions('journals.post')
  post(
    @Param('organizationId', ParseUUIDPipe)
    organizationId: string,

    @Param('id', ParseUUIDPipe)
    id: string,

    @Req()
    request: AuthenticatedRequest,

    @Body()
    body: unknown,
  ) {
    const authUserId = request.ledgerUser?.id;

    if (!authUserId) {
      throw new UnauthorizedException(
        'Identitas pengguna tidak ditemukan.',
      );
    }

    return this.journals.post(
      organizationId,
      id,
      authUserId,
      body,
    );
  }
}
