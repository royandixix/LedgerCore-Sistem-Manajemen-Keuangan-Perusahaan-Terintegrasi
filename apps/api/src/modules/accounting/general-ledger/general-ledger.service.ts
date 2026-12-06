import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const PAGE_SIZE = 100;

type LedgerAccount = {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: 'DEBIT' | 'CREDIT';
  isActive: boolean;
  openingBalance: string;
  totalDebit: string;
  totalCredit: string;
  endingBalance: string;
  lineCount: string;
};

type LedgerLine = {
  id: string;
  journalId: string;
  journalNumber: string;
  entryDate: string;
  description: string;
  lineNo: number;
  debit: string;
  credit: string;
  runningBalance: string;
};

@Injectable()
export class GeneralLedgerService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async list(
    organizationId: string,
    fiscalPeriodId: unknown,
    accountId?: unknown,
    pageValue?: unknown,
  ) {
    if (
      !UUID.test(organizationId) ||
      typeof fiscalPeriodId !== 'string' ||
      !UUID.test(fiscalPeriodId)
    ) {
      throw new BadRequestException(
        'Organisasi dan periode fiskal tidak valid.',
      );
    }

    if (
      accountId !== undefined &&
      (
        typeof accountId !== 'string' ||
        !UUID.test(accountId)
      )
    ) {
      throw new BadRequestException(
        'Akun tidak valid.',
      );
    }

    const requestedAccount =
      typeof accountId === 'string'
        ? accountId.toLowerCase()
        : undefined;

    const rawPage = pageValue ?? '1';

    if (
      typeof rawPage !== 'string' ||
      !/^[1-9]\d{0,5}$/.test(rawPage)
    ) {
      throw new BadRequestException(
        'Nomor halaman tidak valid.',
      );
    }

    const page = Number(rawPage);
    const offset = (page - 1) * PAGE_SIZE;

    return this.prisma.$transaction(
      async (tx) => {
        const period = await tx.fiscalPeriod.findUnique({
          where: {
            id_organizationId: {
              id: fiscalPeriodId,
              organizationId,
            },
          },
          select: {
            id: true,
            name: true,
            startDate: true,
            endDate: true,
            status: true,
          },
        });

        if (!period) {
          throw new NotFoundException(
            'Periode fiskal tidak ditemukan.',
          );
        }

        const startDate =
          period.startDate.toISOString().slice(0, 10);

        const endDate =
          period.endDate.toISOString().slice(0, 10);

        const accounts = await tx.$queryRaw<LedgerAccount[]>`
          WITH movements AS (
            SELECT
              l.account_id,

              COALESCE(
                SUM(l.debit - l.credit)
                FILTER (
                  WHERE j.entry_date < ${startDate}::date
                ),
                0
              ) AS opening_net,

              COALESCE(
                SUM(l.debit)
                FILTER (
                  WHERE j.entry_date >= ${startDate}::date
                ),
                0
              ) AS total_debit,

              COALESCE(
                SUM(l.credit)
                FILTER (
                  WHERE j.entry_date >= ${startDate}::date
                ),
                0
              ) AS total_credit,

              COUNT(*)
                FILTER (
                  WHERE j.entry_date >= ${startDate}::date
                ) AS line_count

            FROM public.journal_lines l

            JOIN public.journal_entries j
              ON j.id = l.journal_entry_id
              AND j.organization_id = l.organization_id

            WHERE
              l.organization_id = ${organizationId}::uuid
              AND j.status = 'POSTED'
              AND j.entry_date <= ${endDate}::date

            GROUP BY l.account_id
          )

          SELECT
            a.id,
            a.code,
            a.name,
            a.type::text AS type,
            a.normal_balance::text AS "normalBalance",
            a.is_active AS "isActive",

            ROUND(
              CASE
                WHEN a.normal_balance = 'DEBIT'
                THEN COALESCE(m.opening_net, 0)
                ELSE -COALESCE(m.opening_net, 0)
              END,
              2
            )::text AS "openingBalance",

            ROUND(
              COALESCE(m.total_debit, 0),
              2
            )::text AS "totalDebit",

            ROUND(
              COALESCE(m.total_credit, 0),
              2
            )::text AS "totalCredit",

            ROUND(
              CASE
                WHEN a.normal_balance = 'DEBIT'
                THEN
                  COALESCE(m.opening_net, 0) +
                  COALESCE(m.total_debit, 0) -
                  COALESCE(m.total_credit, 0)
                ELSE
                  -COALESCE(m.opening_net, 0) -
                  COALESCE(m.total_debit, 0) +
                  COALESCE(m.total_credit, 0)
              END,
              2
            )::text AS "endingBalance",

            COALESCE(
              m.line_count,
              0
            )::text AS "lineCount"

          FROM public.chart_of_accounts a

          LEFT JOIN movements m
            ON m.account_id = a.id

          WHERE
            a.organization_id = ${organizationId}::uuid
            AND a.is_group = false

          ORDER BY a.code ASC
        `;

        const context = {
          organizationId,
          period: {
            id: period.id,
            name: period.name,
            status: period.status,
            startDate,
            endDate,
          },
          accounts,
        };

        if (!requestedAccount) {
          return {
            ...context,
            detail: null,
          };
        }

        const selected = accounts.find(
          (account) => account.id === requestedAccount,
        );

        if (!selected) {
          throw new NotFoundException(
            'Akun Buku Besar tidak ditemukan.',
          );
        }

        const lines = await tx.$queryRaw<LedgerLine[]>`
          SELECT
            l.id,
            j.id AS "journalId",
            j.number AS "journalNumber",
            j.entry_date::text AS "entryDate",
            j.description,
            l.line_no AS "lineNo",
            l.debit::text AS debit,
            l.credit::text AS credit,

            ROUND(
              ${selected.openingBalance}::numeric +

              SUM(
                CASE
                  WHEN ${selected.normalBalance} = 'DEBIT'
                  THEN l.debit - l.credit
                  ELSE l.credit - l.debit
                END
              ) OVER (
                ORDER BY
                  j.entry_date,
                  j.number,
                  l.line_no,
                  l.id

                ROWS BETWEEN
                  UNBOUNDED PRECEDING
                  AND CURRENT ROW
              ),

              2
            )::text AS "runningBalance"

          FROM public.journal_lines l

          JOIN public.journal_entries j
            ON j.id = l.journal_entry_id
            AND j.organization_id = l.organization_id

          WHERE
            l.organization_id = ${organizationId}::uuid
            AND l.account_id = ${requestedAccount}::uuid
            AND j.status = 'POSTED'
            AND j.entry_date >= ${startDate}::date
            AND j.entry_date <= ${endDate}::date

          ORDER BY
            j.entry_date,
            j.number,
            l.line_no,
            l.id

          LIMIT ${PAGE_SIZE}
          OFFSET ${offset}
        `;

        return {
          ...context,
          detail: {
            account: selected,
            lines,
            page,
            pageSize: PAGE_SIZE,
            totalLines: selected.lineCount,
            hasPrevious: page > 1,
            hasNext:
              BigInt(page * PAGE_SIZE) <
              BigInt(selected.lineCount),
          },
        };
      },
      {
        isolationLevel: 'RepeatableRead',
        maxWait: 10000,
        timeout: 20000,
      },
    );
  }
}
