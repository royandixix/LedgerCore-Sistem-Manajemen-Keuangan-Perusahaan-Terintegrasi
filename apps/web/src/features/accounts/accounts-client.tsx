"use client";

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import Swal from "sweetalert2";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CircleAlert,
  Layers3,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";

export type AccountRow = {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: string;
  parentId: string | null;
  isGroup: boolean;
  isActive: boolean;
};

export type OrganizationOption = {
  id: string;
  name: string;
};

export type AccountsView = {
  accounts: AccountRow[];
  organizations: OrganizationOption[];
  organizationId: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  status: "ready" | "session" | "forbidden" | "unavailable" | "choose";
  message: string;
};

const TYPES: Record<string, string> = {
  ASSET: "Aset",
  LIABILITY: "Liabilitas",
  EQUITY: "Ekuitas",
  REVENUE: "Pendapatan",
  EXPENSE: "Beban",
};

export function AccountsClient({
  accounts,
  organizations,
  organizationId,
  isSuperAdmin,
  canManage,
  status,
  message,
}: AccountsView) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");

  const ready = status === "ready";
  const writable = ready && canManage && !!organizationId;

  const [form, setForm] = useState<{
    id: string;
    code: string;
    name: string;
    type: string;
    parentId: string;
    isGroup: boolean;
    organizationId: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);

  const currentForm =
    writable && form?.organizationId === organizationId ? form : null;

  function openForm(account?: AccountRow) {
    setForm({
      id: account?.id ?? "",
      code: account?.code ?? "",
      name: account?.name ?? "",
      type: account?.type ?? "ASSET",
      parentId: account?.parentId ?? "",
      isGroup: account?.isGroup ?? false,
      organizationId,
    });
  }

  async function mutate(
    path: string,
    method: "POST" | "PATCH",
    body?: object,
  ) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getSession();
    const token = data.session?.access_token;

    if (error || !token) {
      throw new Error("Sesi berakhir. Silakan login kembali.");
    }

    const base = (
      process.env.NEXT_PUBLIC_API_URL ??
      "http://127.0.0.1:4000/api/v1"
    ).replace(/\/+$/, "");

    const response = await fetch(
      `${base}/organizations/${encodeURIComponent(organizationId)}/accounts${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      },
    );

    const result = await response.json().catch(() => null);

    if (!response.ok) {
      const message = Array.isArray(result?.message)
        ? result.message.join(", ")
        : result?.message;

      throw new Error(
        typeof message === "string"
          ? message
          : `Permintaan gagal (HTTP ${response.status}).`,
      );
    }

    if (body && "isGroup" in body) {
      if (
        !result ||
        typeof result.isGroup !== "boolean" ||
        result.isGroup !== body.isGroup ||
        ("type" in body && result.type !== body.type)
      ) {
        router.refresh();

        throw new Error(
          "Respons API tidak sesuai dengan kategori atau jenis akun yang dipilih. Periksa kembali data akun."
        );
      }
    }

    router.refresh();
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!currentForm || busy) return;

    setBusy(true);

    try {
      const body = {
        code: currentForm.code.trim().toUpperCase(),
        name: currentForm.name.trim(),
        parentId: currentForm.parentId || null,
        isGroup: currentForm.isGroup,
      };

      await mutate(
        currentForm.id ? `/${currentForm.id}` : "",
        currentForm.id ? "PATCH" : "POST",
        { ...body, type: currentForm.type },
      );

      setForm(null);

      await Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: "Data akun berhasil disimpan.",
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "Gagal menyimpan akun",
        text: error instanceof Error ? error.message : "Terjadi kesalahan.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function deactivateAccount(account: AccountRow) {
    if (!writable || busy) return;

    const confirmation = await Swal.fire({
      icon: "warning",
      title: "Nonaktifkan akun?",
      text: `${account.code} - ${account.name}`,
      showCancelButton: true,
      confirmButtonText: "Nonaktifkan",
      cancelButtonText: "Batal",
      confirmButtonColor: "#dc2626",
    });

    if (!confirmation.isConfirmed) return;

    setBusy(true);

    try {
      await mutate(`/${account.id}/deactivate`, "PATCH");

      await Swal.fire({
        icon: "success",
        title: "Akun dinonaktifkan",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "Gagal menonaktifkan akun",
        text: error instanceof Error ? error.message : "Terjadi kesalahan.",
      });
    } finally {
      setBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return accounts.filter((item) => {
      const matchesText =
        !keyword ||
        `${item.code} ${item.name}`.toLowerCase().includes(keyword);

      const matchesType =
        category === "ALL" || item.type === category;

      const matchesStatus =
        filterStatus === "ALL" ||
        (filterStatus === "ACTIVE" && item.isActive) ||
        (filterStatus === "INACTIVE" && !item.isActive);

      return matchesText && matchesType && matchesStatus;
    });
  }, [accounts, search, category, filterStatus]);

  const parents = useMemo(
    () => new Map(accounts.map((item) => [
      item.id,
      `${item.code} — ${item.name}`,
    ])),
    [accounts],
  );

  const stats = [
    { title: "TOTAL AKUN", value: accounts.length, icon: Wallet },
    {
      title: "AKUN AKTIF",
      value: accounts.filter((a) => a.isActive).length,
      icon: ShieldCheck,
    },
    {
      title: "AKUN INDUK",
      value: accounts.filter((a) => a.isGroup).length,
      icon: Layers3,
    },
    {
      title: "KATEGORI TERISI",
      value: new Set(accounts.map((a) => a.type)).size,
      icon: BookOpen,
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            LEDGERCORE / ACCOUNTING
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-800 sm:text-3xl">
            Chart of Accounts
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Struktur akun keuangan berdasarkan organisasi dan kategori akuntansi.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Dashboard <ArrowRight size={15} />
        </Link>
      </header>

      {isSuperAdmin && organizations.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <label htmlFor="coa-org" className="mb-2 block text-xs font-semibold text-slate-600">
            Organisasi
          </label>
          <select
            id="coa-org"
            value={organizationId}
            onChange={(event) => {
              const id = event.target.value;
              if (organizations.some((org) => org.id === id)) {
                router.push(`/accounts?organizationId=${encodeURIComponent(id)}`);
              }
            }}
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700"
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>{org.name}</option>
            ))}
          </select>
        </section>
      )}

      {status !== "ready" && (
        <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <CircleAlert className="shrink-0 text-amber-600" size={20} />
            <div>
              <h2 className="text-sm font-bold text-amber-900">
                {status === "unavailable"
                  ? "API atau database COA belum siap"
                  : status === "forbidden"
                    ? "Akses dibatasi"
                    : status === "session"
                      ? "Sesi tidak tersedia"
                      : "Organisasi belum tersedia"}
              </h2>
              <p className="mt-2 text-xs leading-6 text-amber-800">
                {message}
              </p>
              <button
                type="button"
                onClick={() => router.refresh()}
                className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-amber-900 underline"
              >
                <RefreshCw size={14} /> Periksa kembali
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article
              key={stat.title}
              className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-bold tracking-widest text-slate-400">
                  {stat.title}
                </p>
                <Icon size={19} className="shrink-0 text-sky-600" />
              </div>
              <p className="mt-4 text-3xl font-bold text-slate-800">
                {ready ? stat.value : "—"}
              </p>
            </article>
          );
        })}
      </section>

      <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-bold text-slate-800">
              Daftar Akun Keuangan
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Data asli dari NestJS API
            </p>
          </div>
          {writable ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => openForm()}
              className="rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              + Tambah Akun
            </button>
          ) : (
            <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
              Mode baca
            </span>
          )}
        </div>

        <div className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_160px_140px] sm:p-5">
          <label className="relative block min-w-0">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              aria-label="Cari akun"
              placeholder="Cari kode atau nama akun..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-lg border border-slate-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-sky-500"
            />
          </label>
          <select
            aria-label="Filter kategori"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
          >
            <option value="ALL">Semua kategori</option>
            {Object.entries(TYPES).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <select
            aria-label="Filter status"
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
          >
            <option value="ALL">Semua status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </select>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[730px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-4">Kode</th>
                <th className="px-4 py-4">Nama akun</th>
                <th className="px-4 py-4">Kategori</th>
                <th className="px-4 py-4">Saldo normal</th>
                <th className="px-4 py-4">Status</th>
                {writable && <th className="px-4 py-4">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((account) => (
                <tr key={account.id} className="hover:bg-slate-50">
                  <td className="px-5 py-4 font-bold text-sky-700">{account.code}</td>
                  <td className="px-4 py-4">
                    <p className="font-semibold text-slate-800">{account.name}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {account.parentId
                        ? `Induk: ${parents.get(account.parentId) ?? "Tidak ditemukan"}`
                        : account.isGroup ? "Akun induk" : "Akun utama"}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {TYPES[account.type] ?? account.type}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {account.normalBalance === "DEBIT" ? "Debit" : "Kredit"}
                  </td>
                  <td className="px-4 py-4">
                    <span className={
                      account.isActive
                        ? "rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700"
                        : "rounded-full bg-slate-100 px-2.5 py-1 text-slate-600"
                    }>
                      {account.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  {writable && (
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={busy}
                          onClick={() => openForm(account)}
                          className="rounded-md border border-sky-200 px-3 py-2 font-semibold text-sky-700">
                          Edit
                        </button>
                        {account.isActive && (
                          <button type="button" disabled={busy}
                            onClick={() => deactivateAccount(account)}
                            className="rounded-md border border-red-200 px-3 py-2 font-semibold text-red-600">
                            Nonaktifkan
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-slate-100 md:hidden">
          {filtered.map((account) => (
            <article key={account.id} className="space-y-2 p-4">
              <p className="text-xs font-bold text-sky-700">{account.code}</p>
              <p className="break-words text-sm font-semibold text-slate-800">
                {account.name}
              </p>
              <p className="text-xs text-slate-500">
                {TYPES[account.type] ?? account.type} ·{" "}
                {account.isActive ? "Aktif" : "Nonaktif"}
              </p>
              {account.parentId && (
                <p className="text-xs text-slate-400">
                  Induk: {parents.get(account.parentId) ?? "Tidak ditemukan"}
                </p>
              )}
              {writable && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" disabled={busy}
                    onClick={() => openForm(account)}
                    className="rounded-md border px-3 py-2 text-xs text-sky-700">
                    Edit
                  </button>
                  {account.isActive && (
                    <button type="button" disabled={busy}
                      onClick={() => deactivateAccount(account)}
                      className="rounded-md border px-3 py-2 text-xs text-red-600">
                      Nonaktifkan
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="px-5 py-12 text-center">
            <BookOpen size={28} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-600">
              {!ready
                ? "Data belum tersedia"
                : accounts.length === 0
                  ? "Belum ada akun keuangan"
                  : "Tidak ada akun sesuai filter"}
            </p>
          </div>
        )}

        <div className="border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
          {ready
            ? `Menampilkan ${filtered.length} dari ${accounts.length} akun`
            : "Menunggu koneksi data COA"}
        </div>
      </section>

      {currentForm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="coa-dialog-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="coa-dialog-title" className="text-xl font-bold text-slate-800">
              {currentForm.id ? "Edit Akun" : "Tambah Akun Keuangan"}
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Kelola struktur akun organisasi.
            </p>

            <form onSubmit={saveAccount} className="mt-6 space-y-4">
              <label className="block text-sm font-semibold">
                Kode akun
                <input required maxLength={32}
                  value={currentForm.code}
                  onChange={e => setForm({...currentForm, code: e.target.value})}
                  className="mt-2 w-full rounded-lg border border-slate-200 p-3"
                  placeholder="1000" />
              </label>

              <label className="block text-sm font-semibold">
                Nama akun
                <input required minLength={2} maxLength={120}
                  value={currentForm.name}
                  onChange={e => setForm({...currentForm, name: e.target.value})}
                  className="mt-2 w-full rounded-lg border border-slate-200 p-3"
                  placeholder="Assets" />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">
                  Kategori
                  <select
                    disabled={busy}
                    value={currentForm.type}
                    onChange={e => setForm({...currentForm, type: e.target.value, parentId: ""})}
                    className="mt-2 w-full rounded-lg border border-slate-200 p-3">
                    {Object.entries(TYPES).map(([key, label]) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-semibold">
                  Saldo normal
                  <input readOnly
                    value={["ASSET", "EXPENSE"].includes(currentForm.type) ? "Debit" : "Kredit"}
                    className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 p-3" />
                </label>
              </div>

              <label className="block text-sm font-semibold">
                Akun induk
                <select value={currentForm.parentId}
                  onChange={e => setForm({...currentForm, parentId: e.target.value})}
                  className="mt-2 w-full rounded-lg border border-slate-200 p-3">
                  <option value="">Tanpa akun induk</option>
                  {accounts.filter(a =>
                    a.isGroup && a.isActive &&
                    a.type === currentForm.type &&
                    a.id !== currentForm.id
                  ).map(a => (
                    <option key={a.id} value={a.id}>{a.code} - {a.name}</option>
                  ))}
                </select>
              </label>

              <div className="space-y-3">
                <label htmlFor="coa-account-kind"
                  className="block text-sm font-semibold text-slate-700">
                  Jenis akun
                </label>

                <select
                  id="coa-account-kind"
                  disabled={busy}
                  value={currentForm.isGroup ? "GROUP" : "DETAIL"}
                  onChange={(event) => {
                    const isGroup = event.currentTarget.value === "GROUP";

                    setForm(previous =>
                      previous ? { ...previous, isGroup } : previous
                    );
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-sky-500"
                >
                  <option value="DETAIL">
                    Akun Detail / Posting Account
                  </option>
                  <option value="GROUP">
                    Akun Induk / Group Account
                  </option>
                </select>

                <div className="rounded-lg border border-sky-100 bg-sky-50 p-4">
                  <p className="text-xs font-semibold text-sky-800">
                    {currentForm.isGroup
                      ? "Group Account"
                      : "Posting Account"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    {currentForm.isGroup
                      ? "Akun pengelompokan yang dapat memiliki akun turunan."
                      : "Akun detail yang dapat digunakan untuk pencatatan transaksi apabila aktif."}
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t pt-4">
                <button type="button" disabled={busy}
                  onClick={() => setForm(null)}
                  className="rounded-lg border px-5 py-2.5 text-sm font-semibold">
                  Batal
                </button>
                <button type="submit" disabled={busy}
                  className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  {busy ? "Memproses..." : "Simpan Akun"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
