import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  FiscalPeriodsClient,
  type FiscalPeriodsView,
  type FiscalPeriodRow,
  type OrganizationOption,
} from "../../../features/fiscal-periods/fiscal-periods-client";



type PageProps = {
  searchParams: Promise<{
    organizationId?: string | string[];
  }>;
};

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function asObject(value: unknown): Record<string, unknown> {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asRows(
  value: unknown,
  key: "periods" | "organizations",
): unknown[] | null {
  if (Array.isArray(value)) return value;

  const root = asObject(value);
  if (Array.isArray(root[key])) return root[key];
  if (Array.isArray(root.data)) return root.data;

  const data = asObject(root.data);
  if (Array.isArray(data[key])) return data[key];

  return null;
}

async function api(path: string, token: string) {
  const base = (
    process.env.NEXT_PUBLIC_API_URL ??
    "http://127.0.0.1:4000/api/v1"
  ).replace(/\/+$/, "");

  try {
    const response = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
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

async function loadView(
  params: Awaited<PageProps["searchParams"]>,
): Promise<FiscalPeriodsView> {
  const initial: FiscalPeriodsView = {
    periods: [],
    organizations: [],
    organizationId: "",
    isSuperAdmin: false,
    canManage: false,
    canClose: false,
    status: "session",
    message: "Sesi belum dapat diverifikasi.",
  };

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const { data: sessionData } = await supabase.auth.getSession();

  const token = sessionData?.session?.access_token;

  if (claimsError || !claimsData?.claims || !token) {
    return { ...initial, message: "Silakan login kembali." };
  }

  const me = await api("/auth/me", token);

  if (!me.ok) {
    return {
      ...initial,
      message: "Identitas pengguna tidak dapat diverifikasi oleh API.",
    };
  }

  const root = asObject(me.payload);
  const data = asObject(root.data);
  const user = asObject(
    root.user ?? data.user ?? root.data ?? root,
  );

  const isSuperAdmin =
    user.role === "SUPER_ADMIN" &&
    user.roleScope === "global" &&
    user.organizationId === null;

  let organizations: OrganizationOption[] = [];
  let organizationId = "";

  if (isSuperAdmin) {
    const result = await api("/organizations", token);
    const found = asRows(result.payload, "organizations");

    if (!result.ok || found === null) {
      return {
        ...initial,
        isSuperAdmin: true,
        status: "unavailable",
        message: "Daftar organisasi belum dapat dimuat.",
      };
    }

    organizations = found.flatMap((value) => {
      const item = asObject(value);
      if (
        typeof item.id !== "string" ||
        !UUID.test(item.id) ||
        typeof item.name !== "string"
      ) return [];

      return [{ id: item.id, name: item.name }];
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

  const access = await api("/auth/permissions", token);
  const permissions = asObject(access.payload).permissions;

  const canManage =
    access.ok &&
    Array.isArray(permissions) &&
    permissions.includes("fiscal-periods.manage");

  const canClose =
    access.ok &&
    Array.isArray(permissions) &&
    permissions.includes("fiscal-periods.close");

  const context = {
    ...initial,
    canManage,
    canClose,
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

  const result = await api(
    `/organizations/${organizationId}/fiscal-periods`,
    token,
  );

  if (result.status === 403) {
    return {
      ...context,
      status: "forbidden",
      message: "Role tidak memiliki permission fiscal-periods.read.",
    };
  }

  const found = asRows(result.payload, "periods");

  if (!result.ok || found === null) {
    return {
      ...context,
      status: "unavailable",
      message: "Data periode fiskal belum dapat dimuat dari API.",
    };
  }

  const items = found.map(asObject);

  const valid = items.every((item) =>
    typeof item.id === "string" &&
    UUID.test(item.id) &&
    typeof item.name === "string" &&
    typeof item.startDate === "string" &&
    typeof item.endDate === "string" &&
    (item.status === "OPEN" || item.status === "CLOSED")
  );

  if (!valid) {
    return {
      ...context,
      status: "unavailable",
      message: "Format respons API periode fiskal tidak sesuai.",
    };
  }

  const periods: FiscalPeriodRow[] = items.map((item) => ({
    id: item.id as string,
    name: item.name as string,
    startDate: (item.startDate as string).slice(0, 10),
    endDate: (item.endDate as string).slice(0, 10),
    status: item.status as "OPEN" | "CLOSED",
    closedAt: typeof item.closedAt === "string"
      ? item.closedAt
      : null,
  }));

  return {
    ...context,
    periods,
    status: "ready",
    message: "",
  };
}

async function Content({ searchParams }: PageProps) {
  const view = await loadView(await searchParams);
  return <FiscalPeriodsClient {...view} />;
}

export default function Page(props: PageProps) {
  return (
    <Suspense fallback={
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Memuat periode fiskal...
      </div>
    }>
      <Content {...props} />
    </Suspense>
  );
}
