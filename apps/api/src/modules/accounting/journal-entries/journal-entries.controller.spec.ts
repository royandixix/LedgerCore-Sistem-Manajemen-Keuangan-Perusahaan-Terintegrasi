import 'reflect-metadata';

import { describe, expect, it, vi } from 'vitest';

import {
  GUARDS_METADATA,
} from '@nestjs/common/constants.js';

import {
  UnauthorizedException,
} from '@nestjs/common';

import {
  ORGANIZATION_PARAM_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from '../../../common/access/access.decorator.js';

import {
  AuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/auth.guard.js';

import {
  PermissionsGuard,
} from '../../../common/guards/permissions.guard.js';

import {
  JournalEntriesController,
} from './journal-entries.controller.js';

import type {
  JournalEntriesService,
} from './journal-entries.service.js';

const org = '11111111-1111-4111-8111-111111111111';
const user = '22222222-2222-4222-8222-222222222222';

function setup() {
  const service = {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };

  const controller = new JournalEntriesController(
    service as unknown as JournalEntriesService,
  );

  return { controller, service };
}

describe('Journal Entries Controller Security', () => {
  it('binds the organization parameter', () => {
    expect(
      Reflect.getMetadata(
        ORGANIZATION_PARAM_KEY,
        JournalEntriesController,
      ),
    ).toBe('organizationId');
  });

  it('requires authentication and permission guards', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        JournalEntriesController,
      ),
    ).toEqual([AuthGuard, PermissionsGuard]);
  });

  it.each([
    ['list', 'journals.read'],
    ['get', 'journals.read'],
    ['create', 'journals.manage'],
    ['update', 'journals.manage'],
  ] as const)(
    '%s requires %s',
    (method, permission) => {
      const handler = Object.getOwnPropertyDescriptor(
        JournalEntriesController.prototype,
        method,
      )?.value;

      expect(
        Reflect.getMetadata(
          REQUIRED_PERMISSIONS_KEY,
          handler,
        ),
      ).toEqual([permission]);
    },
  );

  it('uses the authenticated user identity when creating', async () => {
    const { controller, service } = setup();

    const request = {
      ledgerUser: { id: user },
    } as unknown as AuthenticatedRequest;

    const body = { description: 'Test journal' };

    await controller.create(org, request, body);

    expect(service.create).toHaveBeenCalledWith(
      org,
      user,
      body,
    );
  });

  it('rejects creation without authenticated identity', () => {
    const { controller, service } = setup();

    expect(() =>
      controller.create(
        org,
        {} as AuthenticatedRequest,
        {},
      ),
    ).toThrow(UnauthorizedException);

    expect(service.create).not.toHaveBeenCalled();
  });
});
