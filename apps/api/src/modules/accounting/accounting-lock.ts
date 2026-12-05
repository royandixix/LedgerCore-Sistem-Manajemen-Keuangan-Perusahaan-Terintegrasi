import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function withAccountingLock<T>(
  prisma: PrismaService,
  organizationId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!UUID.test(organizationId)) {
    throw new BadRequestException('Organisasi tidak valid.');
  }

  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM public.organizations
      WHERE id = ${organizationId}::uuid
      FOR UPDATE
    `;

    if (!rows.length) {
      throw new NotFoundException('Organisasi tidak ditemukan.');
    }

    return work(tx);
  }, {
    isolationLevel: 'ReadCommitted',
    maxWait: 10000,
    timeout: 20000,
  });
}
