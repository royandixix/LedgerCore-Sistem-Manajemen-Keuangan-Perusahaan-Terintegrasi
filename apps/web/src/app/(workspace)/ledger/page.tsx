import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

import {
  BookOpen,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Eye,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Filter,
} from "lucide-react";

export const instant = false;

type PageProps = {
  searchParams: Promise<{
    organizationId?: string | string[];
    fiscalPeriodId?: string | string[];
    accountId?: string | string[];
    page?: string | string[];
  }>;
};

type Organization = {
  id: string;
  name: string;
};

type Period = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "OPEN" | "CLOSED";
};

type Account = {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: "DEBIT" | "CREDIT";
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

type LedgerDetail = {
  account: Account;
  lines: LedgerLine[];
  page: number;
  pageSize: number;
  totalLines: string;
  hasPrevious: boolean;
  hasNext: boolean;
};

type LedgerResult = {
  organizationId: string;
  period: Period;
  accounts: Account[];
  detail: LedgerDetail | null;
};

type View = {
  organizations: Organization[];
  periods: Period[];
  organizationId: string;
  fiscalPeriodId: string;
  isSuperAdmin: boolean;
  result: LedgerResult | null;
  message: string;
};

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700";

function object(value: unknown): Record<string, unknown> {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function rows(value: unknown, key: string): unknown[] | null {
  if (Array.isArray(value)) return value;

  const root = object(value);

  if (Array.isArray(root[key])) return root[key];
  if (Array.isArray(root.data)) return root.data;

  const data = object(root.data);

  return Array.isArray(data[key]) ? data[key] : null;
}

function first(value?: string | string[]) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function isMoney(value: unknown): value is string {
  return typeof value === "string" &&
    /^-?\d+(?:\.\d{1,2})?$/.test(value);
}

function isCount(value: unknown): value is string {
  return typeof value === "string" && /^\d+$/.test(value);
}

function isPeriod(value: unknown): value is Period {
  const p = object(value);

  return (
    typeof p.id === "string" &&
    UUID.test(p.id) &&
    typeof p.name === "string" &&
    typeof p.startDate === "string" &&
    typeof p.endDate === "string" &&
    (p.status === "OPEN" || p.status === "CLOSED")
  );
}

function isAccount(value: unknown): value is Account {
  const a = object(value);

  return (
    typeof a.id === "string" &&
    UUID.test(a.id) &&
    typeof a.code === "string" &&
    typeof a.name === "string" &&
    typeof a.type === "string" &&
    (a.normalBalance === "DEBIT" ||
      a.normalBalance === "CREDIT") &&
    typeof a.isActive === "boolean" &&
    isMoney(a.openingBalance) &&
    isMoney(a.totalDebit) &&
    isMoney(a.totalCredit) &&
    isMoney(a.endingBalance) &&
    isCount(a.lineCount)
  );
}

function isLine(value: unknown): value is LedgerLine {
  const l = object(value);

  return (
    typeof l.id === "string" &&
    typeof l.journalId === "string" &&
    typeof l.journalNumber === "string" &&
    typeof l.entryDate === "string" &&
    typeof l.description === "string" &&
    typeof l.lineNo === "number" &&
    isMoney(l.debit) &&
    isMoney(l.credit) &&
    isMoney(l.runningBalance)
  );
}

function isDetail(value: unknown): value is LedgerDetail {
  const d = object(value);

  return (
    isAccount(d.account) &&
    Array.isArray(d.lines) &&
    d.lines.every(isLine) &&
    typeof d.page === "number" &&
    Number.isInteger(d.page) &&
    d.page >= 1 &&
    typeof d.pageSize === "number" &&
    Number.isInteger(d.pageSize) &&
    d.pageSize > 0 &&
    isCount(d.totalLines) &&
    typeof d.hasPrevious === "boolean" &&
    typeof d.hasNext === "boolean"
  );
}

function isLedgerResult(value: unknown): value is LedgerResult {
  const r = object(value);

  return (
    typeof r.organizationId === "string" &&
    isPeriod(r.period) &&
    Array.isArray(r.accounts) &&
    r.accounts.every(isAccount) &&
    (r.detail === null || isDetail(r.detail))
  );
}

function cents(value: string): bigint {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = unsigned.split(".");

  const result =
    BigInt(whole) * BigInt(100) +
    BigInt(fraction.padEnd(2, "0"));

  return negative ? -result : result;
}

function formatCents(value: bigint) {
  const negative = value < BigInt(0);
  const amount = negative ? -value : value;

  return (
    (negative ? "-" : "") +
    new Intl.NumberFormat("id-ID").format(
      amount / BigInt(100),
    ) +
    "," +
    (amount % BigInt(100)).toString().padStart(2, "0")
  );
}

function money(value: string) {
  return formatCents(cents(value));
}

function dateLabel(value: string) {
  const date = new Date(value.slice(0, 10) + "T00:00:00Z");

  if (!Number.isFinite(date.getTime())) return value;

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function normalLabel(value: Account["normalBalance"]) {
  return value === "DEBIT" ? "Debit" : "Kredit";
}

function accountType(value: string) {
  const labels: Record<string, string> = {
    ASSET: "Aset",
    LIABILITY: "Liabilitas",
    EQUITY: "Ekuitas",
    REVENUE: "Pendapatan",
    EXPENSE: "Beban",
  };

  return labels[value] ?? value;
}

function ledgerUrl(
  organizationId: string,
  fiscalPeriodId: string,
  accountId = "",
  page = 1,
) {
  const query = new URLSearchParams();

  if (organizationId) {
    query.set("organizationId", organizationId);
  }

  if (fiscalPeriodId) {
    query.set("fiscalPeriodId", fiscalPeriodId);
  }

  if (accountId) {
    query.set("accountId", accountId);
    query.set("page", String(page));
  }

  return `/ledger?${query.toString()}`;
}

async function api(path: string, token: string) {
  const base = (
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:4000/api/v1"
  ).replace(/\/+$/, "");

  try {
    const response = await fetch(`${base}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });

    const payload: unknown =
      await response.json().catch(() => null);

    return {
      ok: response.ok,
      status: response.status,
      payload,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      payload: null,
    };
  }
}

async function loadView(
  params: Awaited<PageProps["searchParams"]>,
): Promise<View> {
  const initial: View = {
    organizations: [],
    periods: [],
    organizationId: "",
    fiscalPeriodId: "",
    isSuperAdmin: false,
    result: null,
    message: "",
  };

  const supabase = await createClient();

  const { data: claims, error: claimsError } =
    await supabase.auth.getClaims();

  const { data: session } =
    await supabase.auth.getSession();

  const token = session.session?.access_token;

  if (claimsError || !claims?.claims || !token) {
    return {
      ...initial,
      message: "Sesi tidak valid. Silakan login kembali.",
    };
  }

  const me = await api("/auth/me", token);

  if (!me.ok) {
    return {
      ...initial,
      message: "Identitas pengguna gagal diverifikasi.",
    };
  }

  const root = object(me.payload);
  const data = object(root.data);

  const user = object(
    root.user ?? data.user ?? root.data ?? root,
  );

  const access = await api("/auth/permissions", token);

  const permissions = object(access.payload).permissions;

  if (!access.ok || !Array.isArray(permissions)) {
    return {
      ...initial,
      message: "Hak akses gagal diverifikasi.",
    };
  }

  if (!permissions.includes("journals.read")) {
    return {
      ...initial,
      message: "Anda tidak memiliki akses Buku Besar.",
    };
  }

  const isSuperAdmin =
    user.role === "SUPER_ADMIN" &&
    user.roleScope === "global" &&
    user.organizationId === null;

  let organizations: Organization[] = [];
  let organizationId = "";

  if (isSuperAdmin) {
    const response = await api("/organizations", token);
    const found = rows(response.payload, "organizations");

    if (!response.ok || found === null) {
      return {
        ...initial,
        isSuperAdmin,
        message: "Daftar organisasi gagal dimuat.",
      };
    }

    organizations = found.flatMap((value) => {
      const o = object(value);

      if (
        typeof o.id !== "string" ||
        !UUID.test(o.id) ||
        typeof o.name !== "string"
      ) return [];

      return [{ id: o.id, name: o.name }];
    });

    const requested = first(params.organizationId);

    organizationId =
      organizations.find((o) => o.id === requested)?.id ??
      organizations[0]?.id ??
      "";

  } else if (
    user.roleScope === "organization" &&
    typeof user.organizationId === "string" &&
    UUID.test(user.organizationId)
  ) {
    organizationId = user.organizationId;

  } else {
    return {
      ...initial,
      message: "Organisasi pengguna tidak valid.",
    };
  }

  const context = {
    ...initial,
    organizationId,
    organizations,
    isSuperAdmin,
  };

  if (!organizationId) {
    return {
      ...context,
      message: "Belum tersedia organisasi.",
    };
  }

  const path = `/organizations/${organizationId}`;

  const periodResponse =
    await api(`${path}/fiscal-periods`, token);

  const found = rows(
    periodResponse.payload,
    "fiscalPeriods",
  );

  if (
    !periodResponse.ok ||
    found === null ||
    !found.every(isPeriod)
  ) {
    return {
      ...context,
      message: "Periode fiskal gagal dimuat.",
    };
  }

  const periods = found.map((period) => ({
    ...period,
    startDate: period.startDate.slice(0, 10),
    endDate: period.endDate.slice(0, 10),
  })).sort(
    (a, b) => b.startDate.localeCompare(a.startDate),
  );

  const fiscalPeriodId =
    periods.find(
      (p) => p.id === first(params.fiscalPeriodId),
    )?.id ??
    periods[0]?.id ??
    "";

  const scoped = {
    ...context,
    periods,
    fiscalPeriodId,
  };

  if (!fiscalPeriodId) {
    return {
      ...scoped,
      message: "Belum tersedia periode fiskal.",
    };
  }

  const accountId = first(params.accountId);
  const page = first(params.page) || "1";

  if (accountId && !UUID.test(accountId)) {
    return {
      ...scoped,
      message: "ID akun tidak valid.",
    };
  }

  if (!/^[1-9]\d{0,5}$/.test(page)) {
    return {
      ...scoped,
      message: "Nomor halaman tidak valid.",
    };
  }

  const query = new URLSearchParams({
    fiscalPeriodId,
  });

  if (accountId) {
    query.set("accountId", accountId);
    query.set("page", page);
  }

  const response = await api(
    `${path}/ledger?${query.toString()}`,
    token,
  );

  if (!response.ok) {
    return {
      ...scoped,
      message: response.status === 403
        ? "Akses Buku Besar ditolak."
        : response.status === 404
          ? "Akun atau periode fiskal tidak ditemukan."
          : `Buku Besar gagal dimuat (HTTP ${response.status}).`,
    };
  }

  const result = response.payload;

  if (
    !isLedgerResult(result) ||
    result.organizationId !== organizationId ||
    result.period.id !== fiscalPeriodId ||
    (
      accountId
        ? result.detail?.account.id !== accountId.toLowerCase()
        : result.detail !== null
    )
  ) {
    return {
      ...scoped,
      message: "Respons data Buku Besar tidak sesuai.",
    };
  }

  return {
    ...scoped,
    result,
    message: "",
  };
}

async function Content({ searchParams }: PageProps) {
  const view = await loadView(await searchParams);
  const {
    organizations,
    periods,
    organizationId,
    fiscalPeriodId,
    isSuperAdmin,
    result,
    message,
  } = view;

  const detail = result?.detail;
  const account = detail?.account;

  const accounts = result?.accounts ?? [];

  const totalDebit = accounts.reduce(
    (sum, row) => sum + cents(row.totalDebit),
    BigInt(0),
  );

  const totalCredit = accounts.reduce(
    (sum, row) => sum + cents(row.totalCredit),
    BigInt(0),
  );

  const stats = account ? [
    {
      label: "Saldo Awal",
      value: money(account.openingBalance),
      icon: Wallet,
      color: "bg-slate-100 text-slate-600",
    },
    {
      label: "Total Debit",
      value: money(account.totalDebit),
      icon: ArrowDownLeft,
      color: "bg-sky-50 text-sky-600",
    },
    {
      label: "Total Kredit",
      value: money(account.totalCredit),
      icon: ArrowUpRight,
      color: "bg-amber-50 text-amber-600",
    },
    {
      label: "Saldo Akhir",
      value: money(account.endingBalance),
      icon: Landmark,
      color: "bg-emerald-50 text-emerald-600",
    },
  ] : [
    {
      label: "Akun Detail",
      value: String(accounts.length),
      icon: BookOpen,
      color: "bg-slate-100 text-slate-600",
    },
    {
      label: "Total Mutasi Debit",
      value: formatCents(totalDebit),
      icon: ArrowDownLeft,
      color: "bg-sky-50 text-sky-600",
    },
    {
      label: "Total Mutasi Kredit",
      value: formatCents(totalCredit),
      icon: ArrowUpRight,
      color: "bg-amber-50 text-amber-600",
    },
    {
      label: "Selisih Mutasi",
      value: formatCents(totalDebit - totalCredit),
      icon: Landmark,
      color: totalDebit === totalCredit
        ? "bg-emerald-50 text-emerald-600"
        : "bg-red-50 text-red-600",
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-600">
            Accounting Management
          </p>

          <h1 className="mt-1 text-2xl font-bold text-slate-800">
            Buku Besar
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Pantau mutasi transaksi dan saldo setiap akun keuangan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/journals" className={buttonClass}>
            <BookOpen size={17} />
            Jurnal Umum
          </Link>

          <Link
            href={"/trial-balance?" + new URLSearchParams({
              organizationId,
              fiscalPeriodId,
            }).toString()}
            className={primaryClass}
            prefetch={false}
          >
            Neraca Saldo
          </Link>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {isSuperAdmin && organizations.length > 0 && (
          <form
            method="get"
            action="/ledger"
            className="flex flex-wrap items-end gap-3"
          >
            <label className="min-w-52 flex-1 space-y-2 text-sm font-medium text-slate-700">
              <span>Organisasi</span>

              <select
                name="organizationId"
                defaultValue={organizationId}
                className={inputClass}
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className={buttonClass}>
              Pilih Organisasi
            </button>
          </form>
        )}

        {periods.length > 0 && (
          <form
            method="get"
            action="/ledger"
            className="flex flex-wrap items-end gap-3"
          >
            <input
              type="hidden"
              name="organizationId"
              value={organizationId}
            />

            <label className="min-w-52 flex-1 space-y-2 text-sm font-medium text-slate-700">
              <span>Periode Fiskal</span>

              <select
                name="fiscalPeriodId"
                defaultValue={fiscalPeriodId}
                className={inputClass}
              >
                {periods.map((period) => (
                  <option key={period.id} value={period.id}>
                    {period.name} — {period.status}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className={primaryClass}>
              <Filter size={16} />
              Terapkan Periode
            </button>
          </form>
        )}

        {result && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>
              {dateLabel(result.period.startDate)}
              {" — "}
              {dateLabel(result.period.endDate)}
            </span>

            <span className="rounded-full bg-sky-50 px-3 py-1 font-semibold text-sky-700">
              Jurnal POSTED
            </span>
          </div>
        )}
      </div>

      {message && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <CircleAlert size={19} />
          <span className="flex-1">{message}</span>

          {organizationId && fiscalPeriodId && (
            <Link
              href={ledgerUrl(organizationId, fiscalPeriodId)}
              className="font-semibold underline"
              prefetch={false}
            >
              Kembali ke ringkasan
            </Link>
          )}
        </div>
      )}

      {result && (
        <>
          {account && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-100 bg-sky-50 p-4">
              <div>
                <p className="font-bold text-sky-900">
                  {account.code} — {account.name}
                </p>

                <p className="mt-1 text-xs text-sky-700">
                  Saldo normal {normalLabel(account.normalBalance)}
                  {" · "}
                  {accountType(account.type)}
                </p>
              </div>

              <Link
                href={ledgerUrl(organizationId, fiscalPeriodId)}
                className={buttonClass}
                prefetch={false}
              >
                <ChevronLeft size={16} />
                Semua Akun
              </Link>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((item) => (
              <div
                key={item.label}
                className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className={`inline-flex rounded-xl p-3 ${item.color}`}>
                  <item.icon size={22} />
                </div>

                <p className="mt-4 text-sm text-slate-500">
                  {item.label}
                </p>

                <p className="mt-2 break-words text-xl font-bold tabular-nums text-slate-800">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5">
              <div>
                <h2 className="font-bold text-slate-800">
                  Ringkasan Saldo Akun
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Saldo berdasarkan seluruh jurnal posted sampai akhir periode.
                </p>
              </div>

              <form
                method="get"
                action="/ledger"
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="hidden"
                  name="organizationId"
                  value={organizationId}
                />

                <input
                  type="hidden"
                  name="fiscalPeriodId"
                  value={fiscalPeriodId}
                />

                <select
                  aria-label="Pilih akun Buku Besar"
                  name="accountId"
                  defaultValue={account?.id ?? ""}
                  className={`${inputClass} max-w-72`}
                >
                  <option value="">Semua akun</option>

                  {accounts.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.code} — {row.name}
                    </option>
                  ))}
                </select>

                <button type="submit" className={buttonClass}>
                  Tampilkan
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {[
                      "Kode",
                      "Nama Akun",
                      "Saldo Normal",
                      "Saldo Awal",
                      "Debit",
                      "Kredit",
                      "Saldo Akhir",
                      "Aksi",
                    ].map((label) => (
                      <th key={label} className="whitespace-nowrap p-4">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {accounts.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        account?.id === row.id
                          ? "bg-sky-50"
                          : "hover:bg-slate-50"
                      }
                    >
                      <td className="p-4 font-semibold text-sky-700">
                        {row.code}
                      </td>

                      <td className="p-4">
                        <p className="font-medium text-slate-800">
                          {row.name}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {accountType(row.type)}
                          {!row.isActive && " · Nonaktif"}
                        </p>
                      </td>

                      <td className="p-4">
                        {normalLabel(row.normalBalance)}
                      </td>

                      {[
                        row.openingBalance,
                        row.totalDebit,
                        row.totalCredit,
                        row.endingBalance,
                      ].map((value, index) => (
                        <td
                          key={index}
                          className="whitespace-nowrap p-4 text-right tabular-nums"
                        >
                          {money(value)}
                        </td>
                      ))}

                      <td className="p-4">
                        <Link
                          href={ledgerUrl(
                            organizationId,
                            fiscalPeriodId,
                            row.id,
                          )}
                          prefetch={false}
                          className="inline-flex items-center gap-2 rounded-lg border border-sky-100 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                        >
                          <Eye size={15} />
                          Detail
                        </Link>
                      </td>
                    </tr>
                  ))}

                  {accounts.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="p-12 text-center text-slate-500"
                      >
                        Belum ada akun detail pada organisasi ini.
                      </td>
                    </tr>
                  )}
                </tbody>

                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td colSpan={4} className="p-4">
                      Total Mutasi Periode
                    </td>

                    <td className="p-4 text-right tabular-nums">
                      {formatCents(totalDebit)}
                    </td>

                    <td className="p-4 text-right tabular-nums">
                      {formatCents(totalCredit)}
                    </td>

                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {detail && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5">
                <h2 className="font-bold text-slate-800">
                  Riwayat Transaksi
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {detail.account.code} — {detail.account.name}
                </p>

                <p className="mt-2 text-xs text-slate-500">
                  {detail.totalLines} baris transaksi pada periode terpilih.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Tanggal",
                        "Nomor Jurnal",
                        "Deskripsi",
                        "Debit",
                        "Kredit",
                        "Saldo Berjalan",
                      ].map((label) => (
                        <th key={label} className="whitespace-nowrap p-4">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {detail.page === 1 && (
                      <tr className="bg-slate-50 text-slate-600">
                        <td colSpan={5} className="p-4">
                          Saldo Awal Periode
                        </td>

                        <td className="p-4 text-right font-semibold tabular-nums">
                          {money(detail.account.openingBalance)}
                        </td>
                      </tr>
                    )}

                    {detail.lines.map((line) => (
                      <tr key={line.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap p-4">
                          {dateLabel(line.entryDate)}
                        </td>

                        <td className="whitespace-nowrap p-4 font-semibold text-sky-700">
                          {line.journalNumber}
                        </td>

                        <td className="p-4 text-slate-700">
                          {line.description}
                        </td>

                        {[line.debit, line.credit, line.runningBalance].map(
                          (value, index) => (
                            <td
                              key={index}
                              className="whitespace-nowrap p-4 text-right tabular-nums"
                            >
                              {money(value)}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}

                    {detail.lines.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-10 text-center text-slate-500">
                          Tidak ada transaksi pada halaman ini.
                        </td>
                      </tr>
                    )}
                  </tbody>

                  {!detail.hasNext && detail.lines.length > 0 && (
                    <tfoot className="border-t border-slate-200 bg-emerald-50 font-semibold text-emerald-800">
                      <tr>
                        <td colSpan={5} className="p-4">
                          Saldo Akhir Periode
                        </td>

                        <td className="p-4 text-right tabular-nums">
                          {money(detail.account.endingBalance)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4">
                <span className="text-xs text-slate-500">
                  Halaman {detail.page} · Maksimal {detail.pageSize} baris
                </span>

                <div className="flex gap-2">
                  {detail.hasPrevious && (
                    <Link
                      href={ledgerUrl(
                        organizationId,
                        fiscalPeriodId,
                        detail.account.id,
                        detail.page - 1,
                      )}
                      prefetch={false}
                      className={buttonClass}
                    >
                      <ChevronLeft size={16} />
                      Sebelumnya
                    </Link>
                  )}

                  {detail.hasNext && (
                    <Link
                      href={ledgerUrl(
                        organizationId,
                        fiscalPeriodId,
                        detail.account.id,
                        detail.page + 1,
                      )}
                      prefetch={false}
                      className={buttonClass}
                    >
                      Berikutnya
                      <ChevronRight size={16} />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-sky-100 bg-sky-50 p-4 text-xs leading-6 text-sky-800">
            Buku Besar hanya menampilkan jurnal berstatus POSTED.
            Jurnal draft tidak memengaruhi saldo. Saldo ditampilkan
            berdasarkan sisi normal masing-masing akun. Nilai negatif
            menunjukkan saldo berlawanan dengan sisi normal.
          </div>
        </>
      )}
    </div>
  );
}

export default function Page(props: PageProps) {
  return (
    <Suspense fallback={
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Memuat Buku Besar...
      </div>
    }>
      <Content {...props} />
    </Suspense>
  );
}
