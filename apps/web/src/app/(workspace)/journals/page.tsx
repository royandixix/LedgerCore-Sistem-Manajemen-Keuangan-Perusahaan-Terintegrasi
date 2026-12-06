import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

import {
  JournalsClient,
  type JournalRow,
  type JournalAccount,
  type JournalPeriod,
  type JournalView,
} from "../../../features/journals/journals-client";

  export const instant = false;

type PageProps = {
  searchParams: Promise<{
    organizationId?: string | string[];
  }>;
};

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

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
      signal: AbortSignal.timeout(10000),
    });

    const payload: unknown = await response.json().catch(() => null);

    return {
      ok: response.ok,
      status: response.status,
      payload,
    };
  } catch {
    return { ok: false, status: 0, payload: null };
  }
}

function isJournal(value: unknown): value is JournalRow {
  const row = object(value);

  return (
    typeof row.id === "string" &&
    typeof row.organizationId === "string" &&
    typeof row.fiscalPeriodId === "string" &&
    typeof row.number === "string" &&
    typeof row.entryDate === "string" &&
    typeof row.updatedAt === "string" &&
    typeof row.description === "string" &&
    (row.status === "DRAFT" || row.status === "POSTED") &&
    Array.isArray(row.lines) &&
    row.lines.every((value: unknown) => {
      const line = object(value);
      const account = object(line.account);

      return (
        typeof line.id === "string" &&
        typeof line.accountId === "string" &&
        typeof line.lineNo === "number" &&
        typeof line.debit === "string" &&
        typeof line.credit === "string" &&
        typeof account.id === "string" &&
        typeof account.code === "string" &&
        typeof account.name === "string"
      );
    })
  );
}

async function loadView(
  params: Awaited<PageProps["searchParams"]>,
): Promise<JournalView> {
  const initial: JournalView = {
    journals: [],
    accounts: [],
    periods: [],
    organizations: [],
    organizationId: "",
    isSuperAdmin: false,
    canManage: false,
    canPost: false,
    status: "session",
    message: "Sesi belum dapat diverifikasi.",
    referenceError: "",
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
      message: "Silakan login kembali.",
    };
  }

  const me = await api("/auth/me", token);

  if (!me.ok) {
    return {
      ...initial,
      message: "Identitas pengguna belum dapat diverifikasi.",
    };
  }

  const root = object(me.payload);
  const data = object(root.data);

  const user = object(
    root.user ?? data.user ?? root.data ?? root,
  );

  const isSuperAdmin =
    user.role === "SUPER_ADMIN" &&
    user.roleScope === "global" &&
    user.organizationId === null;

  let organizations: JournalView["organizations"] = [];
  let organizationId = "";

  if (isSuperAdmin) {
    const result = await api("/organizations", token);
    const found = rows(result.payload, "organizations");

    if (!result.ok || found === null) {
      return {
        ...initial,
        isSuperAdmin,
        status: "unavailable",
        message: "Daftar organisasi gagal dimuat.",
      };
    }

    organizations = found.flatMap((value) => {
      const row = object(value);

      if (
        typeof row.id !== "string" ||
        !UUID.test(row.id) ||
        typeof row.name !== "string"
      ) return [];

      return [{ id: row.id, name: row.name }];
    });

    const requested = Array.isArray(params.organizationId)
      ? params.organizationId[0]
      : params.organizationId;

    organizationId =
      organizations.find((org) => org.id === requested)?.id ??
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
      status: "forbidden",
      message: "Pengguna tidak memiliki organisasi yang valid.",
    };
  }

  const context = {
    ...initial,
    organizations,
    organizationId,
    isSuperAdmin,
  };

  if (!organizationId) {
    return {
      ...context,
      status: "choose",
      message: "Belum ada organisasi yang tersedia.",
    };
  }

  const access = await api("/auth/permissions", token);
  const permissions = object(access.payload).permissions;

  if (!access.ok || !Array.isArray(permissions)) {
    return {
      ...context,
      status: "unavailable",
      message: "Hak akses pengguna gagal dimuat.",
    };
  }

  if (!permissions.includes("journals.read")) {
    return {
      ...context,
      status: "forbidden",
      message: "Anda tidak memiliki akses Jurnal Umum.",
    };
  }

  const canManage = permissions.includes("journals.manage");
  const canPost = permissions.includes("journals.post");
  const path = `/organizations/${organizationId}`;

  const result = await api(`${path}/journals`, token);
  const found = rows(result.payload, "journals");

  if (
    !result.ok ||
    found === null ||
    !found.every(isJournal) ||
    found.some((row) => row.organizationId !== organizationId)
  ) {
    return {
      ...context,
      status: result.status === 403
        ? "forbidden"
        : "unavailable",
      message: "Data jurnal gagal dimuat atau tidak sesuai.",
    };
  }

  let accounts: JournalAccount[] = [];
  let periods: JournalPeriod[] = [];
  let referenceError = "";

  if (canManage) {
    const [accountResult, periodResult] = await Promise.all([
      api(`${path}/accounts`, token),
      api(`${path}/fiscal-periods`, token),
    ]);

    const accountRows = rows(accountResult.payload, "accounts");
    const periodRows = rows(periodResult.payload, "fiscalPeriods");

    if (
      !accountResult.ok ||
      !periodResult.ok ||
      accountRows === null ||
      periodRows === null
    ) {
      referenceError = "Data akun atau periode fiskal gagal dimuat.";
    } else {
      accounts = accountRows.flatMap((value) => {
        const row = object(value);

        if (
          typeof row.id !== "string" ||
          typeof row.code !== "string" ||
          typeof row.name !== "string" ||
          row.isActive !== true ||
          row.isGroup !== false
        ) return [];

        return [{
          id: row.id,
          code: row.code,
          name: row.name,
        }];
      });

      periods = periodRows.flatMap((value) => {
        const row = object(value);

        if (
          typeof row.id !== "string" ||
          typeof row.name !== "string" ||
          typeof row.startDate !== "string" ||
          typeof row.endDate !== "string" ||
          row.status !== "OPEN"
        ) return [];

        return [{
          id: row.id,
          name: row.name,
          startDate: row.startDate.slice(0, 10),
          endDate: row.endDate.slice(0, 10),
        }];
      });
    }
  }

  return {
    ...context,
    journals: found,
    accounts,
    periods,
    canManage,
    canPost,
    referenceError,
    status: "ready",
    message: "",
  };
}

async function Content({ searchParams }: PageProps) {
  const view = await loadView(await searchParams);

  return (
    <JournalsClient
      key={view.organizationId}
      {...view}
    />
  );
}

export default function Page(props: PageProps) {
  return (
    <Suspense fallback={
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Memuat Jurnal Umum...
      </div>
    }>
      <Content {...props} />
    </Suspense>
  );
}
