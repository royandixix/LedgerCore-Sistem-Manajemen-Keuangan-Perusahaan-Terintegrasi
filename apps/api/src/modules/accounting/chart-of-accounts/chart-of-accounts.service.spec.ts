import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { ChartOfAccountsController } from './chart-of-accounts.controller.js';
import { ChartOfAccountsService } from './chart-of-accounts.service.js';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import {
  ORGANIZATION_PARAM_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from '../../../common/access/access.decorator.js';

const ORG = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

function setup() {
  const prisma = {
    chartOfAccount: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
  };

  const service = new ChartOfAccountsService(
    prisma as unknown as PrismaService,
  );

  return { prisma, service };
}

describe('Stage 7B-2 COA API security', () => {
  it('mengikat parameter organisasi', () => {
    expect(
      Reflect.getMetadata(
        ORGANIZATION_PARAM_KEY,
        ChartOfAccountsController,
      ),
    ).toBe('organizationId');
  });

  it('list mewajibkan accounts.read', () => {
    expect(
      Reflect.getMetadata(
        REQUIRED_PERMISSIONS_KEY,
        // oxlint-disable-next-line typescript/unbound-method
        ChartOfAccountsController.prototype.list,
      ),
    ).toEqual(['accounts.read']);
  });

  it('create mewajibkan accounts.manage', () => {
    expect(
      Reflect.getMetadata(
        REQUIRED_PERMISSIONS_KEY,
        // oxlint-disable-next-line typescript/unbound-method
        ChartOfAccountsController.prototype.create,
      ),
    ).toEqual(['accounts.manage']);
  });

  it('list selalu memfilter organisasi', async () => {
    const { prisma, service } = setup();
    prisma.chartOfAccount.findMany.mockResolvedValue([]);

    await service.list(ORG);

    expect(prisma.chartOfAccount.findMany).toHaveBeenCalledWith({
      where: { organizationId: ORG },
      orderBy: { code: 'asc' },
    });
  });

  it('menolak ID organisasi yang tidak valid', async () => {
    const { service } = setup();

    await expect(
      service.list('invalid'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('detail akun difilter berdasarkan organisasi', async () => {
    const { prisma, service } = setup();
    prisma.chartOfAccount.findFirst.mockResolvedValue(null);

    await expect(
      service.get(ORG, ID),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { id: ID, organizationId: ORG },
    });
  });

  it('create menolak field organisasi dari body', async () => {
    const { service } = setup();

    await expect(
      service.create(ORG, {
        organizationId: ORG,
        code: '1100',
        name: 'Kas',
        type: 'ASSET',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
