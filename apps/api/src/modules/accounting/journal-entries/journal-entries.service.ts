import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

import {
  validateJournalDraft,
  isPostingAccount,
  type JournalDraft,
} from './journal-entries.domain.js';

import {
  canPostInFiscalPeriod,
} from '../fiscal-periods/fiscal-periods.domain.js';

type JournalInput = JournalDraft & {
  fiscalPeriodId: string;
};

type Transaction = Prisma.TransactionClient;

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const journalInclude = {
  lines: {
    orderBy: { lineNo: 'asc' },
    include: {
      account: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
} as const;

function object(
  value: unknown,
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new BadRequestException('Format data tidak valid.');
  }

  return value as Record<string, unknown>;
}

function allowedKeys(
  value: Record<string, unknown>,
  keys: string[],
) {
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      throw new BadRequestException(
        `Field ${key} tidak diizinkan.`,
      );
    }
  }
}

function requiredString(
  value: unknown,
  field: string,
): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(
      `Field ${field} harus berupa teks.`,
    );
  }

  return value;
}

function parseInput(body: unknown): JournalInput {
  const value = object(body);

  allowedKeys(value, [
    'fiscalPeriodId',
    'entryDate',
    'description',
    'lines',
  ]);

  const fiscalPeriodId = requiredString(
    value.fiscalPeriodId,
    'fiscalPeriodId',
  ).toLowerCase();

  if (!UUID.test(fiscalPeriodId)) {
    throw new BadRequestException('Periode fiskal tidak valid.');
  }

  if (
    !Array.isArray(value.lines) ||
    value.lines.length < 2 ||
    value.lines.length > 200
  ) {
    throw new BadRequestException(
      'Jurnal harus memiliki 2-200 baris transaksi.',
    );
  }

  const rows: unknown[] = value.lines;

  const input: JournalInput = {
    fiscalPeriodId,
    entryDate: requiredString(value.entryDate, 'entryDate'),
    description: requiredString(
      value.description,
      'description',
    ).trim(),

    lines: rows.map((row) => {
      const line = object(row);

      allowedKeys(line, ['accountId', 'debit', 'credit']);

      return {
        accountId: requiredString(
          line.accountId,
          'accountId',
        ).toLowerCase(),
        debit: requiredString(line.debit, 'debit'),
        credit: requiredString(line.credit, 'credit'),
      };
    }),
  };

  const result = validateJournalDraft(input);

  if (!result.isValid) {
    throw new BadRequestException(result.errors);
  }

  return input;
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class JournalEntriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    return this.prisma.journalEntry.findMany({
      where: { organizationId },
      include: journalInclude,
      orderBy: [
        { entryDate: 'desc' },
        { number: 'desc' },
      ],
      take: 100,
    });
  }

  async get(organizationId: string, id: string) {
    const journal = await this.prisma.journalEntry.findUnique({
      where: {
        id_organizationId: { id, organizationId },
      },
      include: journalInclude,
    });

    if (!journal) {
      throw new NotFoundException('Jurnal tidak ditemukan.');
    }

    return journal;
  }

  async create(
    organizationId: string,
    authUserId: string,
    body: unknown,
  ) {
    const input = parseInput(body);

    if (!UUID.test(authUserId)) {
      throw new BadRequestException('Identitas pengguna tidak valid.');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizationId);

      await this.validateReferences(
        tx,
        organizationId,
        input,
      );

      const number = await this.nextNumber(
        tx,
        organizationId,
        input.entryDate,
      );

      const journal = await tx.journalEntry.create({
        data: {
          organizationId,
          fiscalPeriodId: input.fiscalPeriodId,
          number,
          entryDate: new Date(
            `${input.entryDate}T00:00:00.000Z`,
          ),
          description: input.description,
          status: 'DRAFT',
          createdBy: authUserId,
        },
      });

      await this.insertLines(
        tx,
        organizationId,
        journal.id,
        input,
      );

      return tx.journalEntry.findUniqueOrThrow({
        where: {
          id_organizationId: {
            id: journal.id,
            organizationId,
          },
        },
        include: journalInclude,
      });
    }, {
      isolationLevel: 'ReadCommitted',
      maxWait: 10000,
      timeout: 20000,
    });
  }

  async update(
    organizationId: string,
    id: string,
    body: unknown,
  ) {
    const input = parseInput(body);

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizationId);

      const current = await tx.journalEntry.findUnique({
        where: {
          id_organizationId: { id, organizationId },
        },
      });

      if (!current) {
        throw new NotFoundException('Jurnal tidak ditemukan.');
      }

      if (current.status !== 'DRAFT') {
        throw new ConflictException(
          'Jurnal yang sudah diposting tidak dapat diedit.',
        );
      }

      if (current.fiscalPeriodId !== input.fiscalPeriodId) {
        throw new ConflictException(
          'Periode fiskal jurnal tidak dapat diganti.',
        );
      }

      if (
        dateOnly(current.entryDate).slice(0, 7) !==
        input.entryDate.slice(0, 7)
      ) {
        throw new ConflictException(
          'Tanggal jurnal tidak boleh berpindah bulan.',
        );
      }

      await this.validateReferences(
        tx,
        organizationId,
        input,
      );

      const updated = await tx.journalEntry.updateMany({
        where: {
          id,
          organizationId,
          status: 'DRAFT',
          updatedAt: current.updatedAt,
        },
        data: {
          entryDate: new Date(
            `${input.entryDate}T00:00:00.000Z`,
          ),
          description: input.description,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          'Jurnal telah berubah. Muat ulang halaman.',
        );
      }

      await tx.journalLine.deleteMany({
        where: {
          journalEntryId: id,
          organizationId,
        },
      });

      await this.insertLines(
        tx,
        organizationId,
        id,
        input,
      );

      return tx.journalEntry.findUniqueOrThrow({
        where: {
          id_organizationId: { id, organizationId },
        },
        include: journalInclude,
      });
    }, {
      isolationLevel: 'ReadCommitted',
      maxWait: 10000,
      timeout: 20000,
    });
  }

  private async lockOrganization(
    tx: Transaction,
    organizationId: string,
  ) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM public.organizations
      WHERE id = ${organizationId}::uuid
      FOR UPDATE
    `;

    if (!rows.length) {
      throw new NotFoundException('Organisasi tidak ditemukan.');
    }
  }

  private async validateReferences(
    tx: Transaction,
    organizationId: string,
    input: JournalInput,
  ) {
    await tx.$queryRaw`
      SELECT id
      FROM public.fiscal_periods
      WHERE id = ${input.fiscalPeriodId}::uuid
        AND organization_id = ${organizationId}::uuid
      FOR UPDATE
    `;

    const period = await tx.fiscalPeriod.findUnique({
      where: {
        id_organizationId: {
          id: input.fiscalPeriodId,
          organizationId,
        },
      },
    });

    if (!period) {
      throw new NotFoundException(
        'Periode fiskal tidak ditemukan pada organisasi ini.',
      );
    }

    if (!canPostInFiscalPeriod(
      period.status,
      input.entryDate,
      {
        startDate: dateOnly(period.startDate),
        endDate: dateOnly(period.endDate),
      },
    )) {
      throw new ConflictException(
        'Tanggal transaksi harus berada dalam periode terbuka.',
      );
    }

    const ids = [
      ...new Set(input.lines.map((line) => line.accountId)),
    ].sort();

    const accounts = await tx.$queryRaw<{
      id: string;
      isActive: boolean;
      isGroup: boolean;
    }[]>(Prisma.sql`
      SELECT
        id,
        is_active AS "isActive",
        is_group AS "isGroup"
      FROM public.chart_of_accounts
      WHERE organization_id = ${organizationId}::uuid
        AND id IN (
          ${Prisma.join(
            ids.map((id) => Prisma.sql`${id}::uuid`),
          )}
        )
      ORDER BY id
      FOR UPDATE
    `);

    if (accounts.length !== ids.length) {
      throw new BadRequestException(
        'Terdapat akun yang bukan milik organisasi ini.',
      );
    }

    if (accounts.some((account) => !isPostingAccount(account))) {
      throw new BadRequestException(
        'Jurnal hanya dapat menggunakan akun detail yang aktif.',
      );
    }
  }


  async post(
    organizationId: string,
    id: string,
    authUserId: string,
    body: unknown,
  ) {
    const uuid =
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

    if (!uuid.test(authUserId)) {
      throw new BadRequestException(
        'Identitas pengguna posting tidak valid.',
      );
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      throw new BadRequestException(
        'Permintaan posting tidak valid.',
      );
    }

    const payload = body as Record<string, unknown>;
    const expectedUpdatedAt = payload.expectedUpdatedAt;

    if (
      Object.keys(payload).length !== 1 ||
      typeof expectedUpdatedAt !== 'string' ||
      !Number.isFinite(Date.parse(expectedUpdatedAt))
    ) {
      throw new BadRequestException(
        'Versi jurnal wajib disertakan.',
      );
    }

    const expectedVersion =
      new Date(expectedUpdatedAt).toISOString();

    return this.prisma.$transaction(
      async (tx) => {
        await this.lockOrganization(tx, organizationId);

        const current = await tx.journalEntry.findUnique({
          where: {
            id_organizationId: {
              id,
              organizationId,
            },
          },
          include: journalInclude,
        });

        if (!current) {
          throw new NotFoundException(
            'Jurnal tidak ditemukan.',
          );
        }

        if (current.status !== 'DRAFT') {
          throw new ConflictException(
            'Jurnal sudah diposting dan tidak dapat diposting ulang.',
          );
        }

        if (current.updatedAt.toISOString() !== expectedVersion) {
          throw new ConflictException(
            'Jurnal telah berubah. Muat ulang dan periksa kembali.',
          );
        }

        const input: JournalInput = {
          fiscalPeriodId: current.fiscalPeriodId,
          entryDate: current.entryDate.toISOString().slice(0, 10),
          description: current.description,
          lines: current.lines.map((line) => ({
            accountId: line.accountId,
            debit: line.debit.toFixed(2),
            credit: line.credit.toFixed(2),
          })),
        };

        const validation = validateJournalDraft(input);

        if (!validation.isValid) {
          throw new BadRequestException(
            validation.errors,
          );
        }

        if (current.lines.some(
          (line, index) => line.lineNo !== index + 1,
        )) {
          throw new BadRequestException(
            'Urutan baris jurnal tidak valid.',
          );
        }

        await this.validateReferences(
          tx,
          organizationId,
          input,
        );

        const result = await tx.journalEntry.updateMany({
          where: {
            id,
            organizationId,
            status: 'DRAFT',
            updatedAt: current.updatedAt,
          },
          data: {
            status: 'POSTED',
            postedAt: new Date(),
            postedBy: authUserId,
          },
        });

        if (result.count !== 1) {
          throw new ConflictException(
            'Jurnal berubah saat posting berlangsung.',
          );
        }

        return tx.journalEntry.findUniqueOrThrow({
          where: {
            id_organizationId: {
              id,
              organizationId,
            },
          },
          include: journalInclude,
        });
      },
      {
        isolationLevel: 'ReadCommitted',
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }

  private async nextNumber(
    tx: Transaction,
    organizationId: string,
    entryDate: string,
  ) {
    const month = entryDate.slice(0, 7).replace('-', '');
    const prefix = `JE-${month}-`;

    const latest = await tx.journalEntry.findFirst({
      where: {
        organizationId,
        number: { startsWith: prefix },
      },
      orderBy: { number: 'desc' },
      select: { number: true },
    });

    const suffix = latest?.number.slice(prefix.length);

    if (suffix !== undefined && !/^\d{6}$/.test(suffix)) {
      throw new ConflictException(
        'Format nomor jurnal sebelumnya tidak valid.',
      );
    }

    const sequence = suffix ? Number(suffix) + 1 : 1;

    if (sequence > 999999) {
      throw new ConflictException(
        'Batas nomor jurnal bulanan telah tercapai.',
      );
    }

    return prefix + String(sequence).padStart(6, '0');
  }

  private async insertLines(
    tx: Transaction,
    organizationId: string,
    journalEntryId: string,
    input: JournalInput,
  ) {
    await tx.journalLine.createMany({
      data: input.lines.map((line, index) => ({
        organizationId,
        journalEntryId,
        accountId: line.accountId,
        lineNo: index + 1,
        debit: line.debit,
        credit: line.credit,
      })),
    });
  }
}
