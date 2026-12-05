import type { Prisma } from '../../../generated/prisma/client.js';
import { withAccountingLock } from '../accounting-lock.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import {
  ACCOUNT_TYPES,
  normalBalanceFor,
  normalizeAccountCode,
  validateAccountDraft,
  type AccountType,
} from '../../accounts/accounts.domain.js';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function checkId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new BadRequestException('UUID tidak valid.');
  }
}

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Body harus berupa objek.');
  }
  return value as Record<string, unknown>;
}

function checkKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): void {
  if (
    !Object.keys(value).length ||
    Object.keys(value).some((key) => !allowed.includes(key))
  ) {
    throw new BadRequestException('Field permintaan tidak valid.');
  }
}

function isAccountType(value: unknown): value is AccountType {
  return (
    typeof value === 'string' &&
    (ACCOUNT_TYPES as readonly string[]).includes(value)
  );
}

function databaseError(error: unknown): never {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 'P2002') {
      throw new ConflictException(
        'Kode akun sudah digunakan dalam organisasi ini.',
      );
    }
    if (error.code === 'P2025') {
      throw new NotFoundException('Akun tidak ditemukan.');
    }
    if (error.code === 'P2003') {
      throw new BadRequestException(
        'Relasi organisasi atau akun induk tidak valid.',
      );
    }
  }
  throw error;
}

@Injectable()
export class ChartOfAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    checkId(organizationId);
    return this.prisma.chartOfAccount.findMany({
      where: { organizationId },
      orderBy: { code: 'asc' },
    });
  }

  async get(organizationId: string, id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    checkId(organizationId);
    checkId(id);

    const account = await db.chartOfAccount.findFirst({
      where: { id, organizationId },
    });

    if (!account) {
      throw new NotFoundException('Akun tidak ditemukan.');
    }

    return account;
  }

  private async checkParent(
    organizationId: string,
    type: AccountType,
    parentId: string | null,
    accountId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const visited = new Set<string>();
    let cursor = parentId;
    let depth = 0;

    while (cursor) {
      checkId(cursor);

      if (cursor === accountId || visited.has(cursor)) {
        throw new BadRequestException(
          'Hierarki akun membentuk siklus.',
        );
      }

      if (++depth > 100) {
        throw new BadRequestException(
          'Hierarki akun terlalu dalam.',
        );
      }

      visited.add(cursor);

      const parent = await db.chartOfAccount.findFirst({
        where: {
          id: cursor,
          organizationId,
        },
      });

      if (
        !parent ||
        !parent.isActive ||
        !parent.isGroup ||
        parent.type !== type
      ) {
        throw new BadRequestException(
          'Akun induk harus aktif, berupa grup, '
          + 'dan berkategori sama dalam organisasi ini.',
        );
      }

      cursor = parent.parentId;
    }
  }

  async create(organizationId: string, body: unknown) {
    checkId(organizationId);

    const value = objectBody(body);

    checkKeys(value, [
      'code', 'name', 'type', 'parentId', 'isGroup',
    ]);

    if (
      typeof value.code !== 'string' ||
      typeof value.name !== 'string' ||
      !isAccountType(value.type)
    ) {
      throw new BadRequestException(
        'Kode, nama, atau kategori akun tidak valid.',
      );
    }

    const type = value.type;
    const code = normalizeAccountCode(value.code);
    const name = value.name.trim();

    const errors = validateAccountDraft({
      code, name, type,
    });

    if (errors.length) {
      throw new BadRequestException(errors);
    }

    const parentId = value.parentId ?? null;

    if (parentId !== null) checkId(parentId);

    if (
      value.isGroup !== undefined &&
      typeof value.isGroup !== 'boolean'
    ) {
      throw new BadRequestException('isGroup harus boolean.');
    }

    return withAccountingLock(this.prisma, organizationId, async (tx) => {
      await this.checkParent(
        organizationId,
        type,
        parentId,
        undefined,
        tx,
      );

      const organization = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { id: true },
      });

      if (!organization) {
        throw new NotFoundException('Organisasi tidak ditemukan.');
      }

      return tx.chartOfAccount.create({
        data: {
          organizationId,
          code,
          name,
          type,
          normalBalance: normalBalanceFor(type),
          parentId,
          isGroup: value.isGroup === true,
        },
      }).catch(databaseError);
    });
  }

  async update(
    organizationId: string,
    id: string,
    body: unknown,
  ) {
    checkId(organizationId);
    checkId(id);
    return withAccountingLock(this.prisma, organizationId, async (tx) => {
      const current = await this.get(organizationId, id, tx);
      const value = objectBody(body);

      checkKeys(value, [
        'code', 'name', 'type', 'parentId', 'isGroup',
      ]);

      if (
        value.code !== undefined &&
        typeof value.code !== 'string'
      ) {
        throw new BadRequestException('Kode akun tidak valid.');
      }

      if (
        value.name !== undefined &&
        typeof value.name !== 'string'
      ) {
        throw new BadRequestException('Nama akun tidak valid.');
      }

      if (
        value.isGroup !== undefined &&
        typeof value.isGroup !== 'boolean'
      ) {
        throw new BadRequestException('isGroup harus boolean.');
      }

      if (
        value.parentId !== undefined &&
        value.parentId !== null
      ) {
        checkId(value.parentId);
      }

      const requestedType =
        value.type === undefined ? current.type : value.type;

      if (!isAccountType(requestedType)) {
        throw new BadRequestException(
          'Kategori akun tidak valid.',
        );
      }

      const type = requestedType;

      if (type !== current.type) {
        const child = await tx.chartOfAccount.findFirst({
          where: { organizationId, parentId: id },
          select: { id: true },
        });

        if (child) {
          throw new ConflictException(
            'Kategori akun tidak dapat diubah karena masih memiliki akun turunan.',
          );
        }
      }

      const code = value.code === undefined
        ? current.code
        : normalizeAccountCode(value.code as string);

      const name = value.name === undefined
        ? current.name
        : (value.name as string).trim();

      const errors = validateAccountDraft({
        code,
        name,
        type,
      });

      if (errors.length) {
        throw new BadRequestException(errors);
      }

      const parentId = value.parentId === undefined
        ? current.parentId
        : value.parentId as string | null;

      await this.checkParent(
        organizationId,
        type,
        parentId,
        id,
        tx,
      );

      if (value.isGroup === false && current.isGroup) {
        const child = await tx.chartOfAccount.findFirst({
          where: { organizationId, parentId: id },
          select: { id: true },
        });

        if (child) {
          throw new ConflictException(
            'Akun masih memiliki akun turunan.',
          );
        }
      }

      const structureChanged =
        code !== current.code ||
        parentId !== current.parentId ||
        (value.type !== undefined && value.type !== current.type) ||
        (value.isGroup !== undefined && value.isGroup !== current.isGroup);

      if (structureChanged) {
        const usage = await tx.journalLine.findFirst({
          where: {
            organizationId,
            accountId: id,
          },
          select: { id: true },
        });

        if (usage) {
          throw new ConflictException(
            'Struktur akun tidak dapat diubah karena sudah digunakan dalam jurnal.',
          );
        }
      }

      return tx.chartOfAccount.update({
        where: {
          id_organizationId: { id, organizationId },
        },
        data: {
          code,
          name,
          type,
          normalBalance: normalBalanceFor(type),
          parentId,
          isGroup: value.isGroup === undefined
            ? current.isGroup
            : value.isGroup as boolean,
        },
      }).catch(databaseError);
    });
  }

  async deactivate(organizationId: string, id: string) {
    checkId(organizationId);
    checkId(id);
    return withAccountingLock(this.prisma, organizationId, async (tx) => {
      const account = await this.get(organizationId, id, tx);

      if (!account.isActive) return account;

      const pending = await tx.journalLine.findFirst({
        where: {
          organizationId,
          accountId: id,
          journalEntry: {
            status: 'DRAFT',
          },
        },
        select: { id: true },
      });

      if (pending) {
        throw new ConflictException(
          'Akun masih digunakan dalam jurnal draft.',
        );
      }

      const activeChild = await tx.chartOfAccount.findFirst({
        where: {
          organizationId,
          parentId: id,
          isActive: true,
        },
        select: { id: true },
      });

      if (activeChild) {
        throw new ConflictException(
          'Nonaktifkan akun turunan terlebih dahulu.',
        );
      }

      return tx.chartOfAccount.update({
        where: {
          id_organizationId: { id, organizationId },
        },
        data: { isActive: false },
      }).catch(databaseError);
    });
  }
}
