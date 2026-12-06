import { Suspense } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

import {
  Scale,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  CircleAlert,
  BookOpen,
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


type BalanceAmounts = {
  openingDebit: string;
  openingCredit: string;
  movementDebit: string;
  movementCredit: string;
  closingDebit: string;
  closingCredit: string;
};

type BalanceAccount = BalanceAmounts & {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: "DEBIT" | "CREDIT";
  isActive: boolean;
};

type TrialBalanceResult = {
  organizationId: string;
  period: Period;
  accounts: BalanceAccount[];
  totals: BalanceAmounts;
  openingDifference: string;
  movementDifference: string;
  closingDifference: string;
  isBalanced: boolean;
};

type View = {
  organizations: Organization[];
  periods: Period[];
  organizationId: string;
  fiscalPeriodId: string;
  isSuperAdmin: boolean;
  result: TrialBalanceResult | null;
  message: string;
};

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const amountKeys = [
  "openingDebit",
  "openingCredit",
  "movementDebit",
  "movementCredit",
  "closingDebit",
  "closingCredit",
] as const;

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700";

function isAmounts(value: unknown): value is BalanceAmounts {
  const row = object(value);

  return amountKeys.every((key) => {
    const amount = row[key];

    return isMoney(amount) && cents(amount) >= BigInt(0);
  });
}

function isAccount(value: unknown): value is BalanceAccount {
  const row = object(value);

  return (
    typeof row.id === "string" &&
    UUID.test(row.id) &&
    typeof row.code === "string" &&
    typeof row.name === "string" &&
    typeof row.type === "string" &&
    typeof row.isActive === "boolean" &&
    (
      row.normalBalance === "DEBIT" ||
      row.normalBalance === "CREDIT"
    ) &&
    isAmounts(value)
  );
}

function isResult(value: unknown): value is TrialBalanceResult {
  const r = object(value);

  return (
    typeof r.organizationId === "string" &&
    isPeriod(r.period) &&
    Array.isArray(r.accounts) &&
    r.accounts.every(isAccount) &&
    isAmounts(r.totals) &&
    isMoney(r.openingDifference) &&
    isMoney(r.movementDifference) &&
    isMoney(r.closingDifference) &&
    typeof r.isBalanced === "boolean"
  );
}

function verifyTotals(result: TrialBalanceResult) {
  const totalsValid = amountKeys.every((key) => {
    const sum = result.accounts.reduce(
      (total, row) => total + cents(row[key]),
      BigInt(0),
    );

    return sum === cents(result.totals[key]);
  });

  const opening =
    cents(result.totals.openingDebit) -
    cents(result.totals.openingCredit);

  const movement =
    cents(result.totals.movementDebit) -
    cents(result.totals.movementCredit);

  const closing =
    cents(result.totals.closingDebit) -
    cents(result.totals.closingCredit);

  const rowsValid = result.accounts.every((row) => {
    const start =
      cents(row.openingDebit) - cents(row.openingCredit);

    const change =
      cents(row.movementDebit) - cents(row.movementCredit);

    const end =
      cents(row.closingDebit) - cents(row.closingCredit);

    return start + change === end &&
      (
        cents(row.openingDebit) === BigInt(0) ||
        cents(row.openingCredit) === BigInt(0)
      ) &&
      (
        cents(row.closingDebit) === BigInt(0) ||
        cents(row.closingCredit) === BigInt(0)
      );
  });

  return totalsValid &&
    rowsValid &&
    opening === cents(result.openingDifference) &&
    movement === cents(result.movementDifference) &&
    closing === cents(result.closingDifference) &&
    result.isBalanced === (
      opening === BigInt(0) &&
      movement === BigInt(0) &&
      closing === BigInt(0)
    );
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
      message: "Anda tidak memiliki akses Neraca Saldo.",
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


  const query = new URLSearchParams({
    fiscalPeriodId,
  });

  const response = await api(
    `${path}/trial-balance?${query.toString()}`,
    token,
  );

  if (!response.ok) {
    return {
      ...scoped,
      message:
        `Neraca Saldo gagal dimuat (HTTP ${response.status}).`,
    };
  }

  const result = response.payload;

  if (
    !isResult(result) ||
    result.organizationId !== organizationId ||
    result.period.id !== fiscalPeriodId ||
    !verifyTotals(result)
  ) {
    return {
      ...scoped,
      message: "Integritas data Neraca Saldo tidak sesuai.",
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

  const ledgerHref = "/ledger?" + new URLSearchParams({
    organizationId,
    fiscalPeriodId,
  }).toString();

  const stats = result ? [
    {
      label: "Total Saldo Debit",
      value: money(result.totals.closingDebit),
      icon: ArrowDownLeft,
      color: "bg-sky-50 text-sky-600",
    },
    {
      label: "Total Saldo Kredit",
      value: money(result.totals.closingCredit),
      icon: ArrowUpRight,
      color: "bg-amber-50 text-amber-600",
    },
    {
      label: "Selisih Saldo",
      value: money(result.closingDifference),
      icon: Scale,
      color: result.isBalanced
        ? "bg-emerald-50 text-emerald-600"
        : "bg-red-50 text-red-600",
    },
    {
      label: "Status Neraca",
      value: result.isBalanced
        ? "Seimbang"
        : "Tidak Seimbang",
      icon: result.isBalanced
        ? CheckCircle
        : CircleAlert,
      color: result.isBalanced
        ? "bg-emerald-50 text-emerald-600"
        : "bg-red-50 text-red-600",
    },
  ] : [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-600">
            Accounting Management
          </p>

          <h1 className="mt-1 text-2xl font-bold text-slate-800">
            Neraca Saldo
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Periksa keseimbangan saldo debit dan kredit perusahaan.
          </p>
        </div>

        <Link
          href={ledgerHref}
          className={buttonClass}
          prefetch={false}
        >
          <BookOpen size={17} />
          Buku Besar
        </Link>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {isSuperAdmin && organizations.length > 0 && (
          <form
            method="get"
            action="/trial-balance"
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
            action="/trial-balance"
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
          <p className="text-xs text-slate-500">
            {dateLabel(result.period.startDate)}
            {" — "}
            {dateLabel(result.period.endDate)}
          </p>
        )}
      </div>

      {message && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <CircleAlert size={19} />
          {message}
        </div>
      )}

      {result && (
        <>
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

          <div className={
            result.isBalanced
              ? "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
              : "rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          }>
            <p className="font-semibold">
              {result.isBalanced
                ? "Neraca saldo seimbang"
                : "Neraca saldo tidak seimbang"}
            </p>

            <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
              <span>
                Selisih saldo awal: {money(result.openingDifference)}
              </span>

              <span>
                Selisih mutasi: {money(result.movementDifference)}
              </span>

              <span>
                Selisih saldo akhir: {money(result.closingDifference)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5">
              <h2 className="font-bold text-slate-800">
                Laporan Neraca Saldo
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                {result.accounts.length} akun detail · Jurnal POSTED
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1150px] border-collapse text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th rowSpan={2} className="p-4 text-left">
                      Kode
                    </th>

                    <th rowSpan={2} className="p-4 text-left">
                      Nama Akun
                    </th>

                    {[
                      "Saldo Awal",
                      "Mutasi Periode",
                      "Saldo Akhir",
                    ].map((label) => (
                      <th
                        key={label}
                        colSpan={2}
                        className="border-l border-slate-200 p-3 text-center font-semibold"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>

                  <tr className="border-t border-slate-200">
                    {amountKeys.map((key, index) => (
                      <th
                        key={key}
                        className="p-3 text-right"
                      >
                        {index % 2 === 0 ? "Debit" : "Kredit"}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {result.accounts.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50"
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

                      {amountKeys.map((key) => (
                        <td
                          key={key}
                          className="whitespace-nowrap p-4 text-right tabular-nums"
                        >
                          {money(row[key])}
                        </td>
                      ))}
                    </tr>
                  ))}

                  {result.accounts.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="p-12 text-center text-slate-500"
                      >
                        Belum ada akun detail.
                      </td>
                    </tr>
                  )}
                </tbody>

                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-800">
                  <tr>
                    <td colSpan={2} className="p-4">
                      TOTAL
                    </td>

                    {amountKeys.map((key) => (
                      <td
                        key={key}
                        className="whitespace-nowrap p-4 text-right tabular-nums"
                      >
                        {money(result.totals[key])}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-6 text-slate-500">
            Neraca saldo bersumber dari jurnal yang telah diposting.
            Saldo awal ditambah mutasi debit dan dikurangi mutasi kredit
            menghasilkan saldo akhir bersih setiap akun.
            Keseimbangan debit dan kredit tidak menjamin seluruh
            pencatatan transaksi telah diklasifikasikan dengan benar.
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
        Memuat Neraca Saldo...
      </div>
    }>
      <Content {...props} />
    </Suspense>
  );
}
