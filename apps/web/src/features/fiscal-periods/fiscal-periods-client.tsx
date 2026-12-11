"use client";

import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Swal from "sweetalert2";
import { createClient } from "@/lib/supabase/client";

import {
  ArrowRight,
  CalendarDays,
  Lock,
  Unlock,
  Search,
  RefreshCw,
  CircleAlert,
} from "lucide-react";

export type FiscalPeriodRow = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "OPEN" | "CLOSED";
  closedAt: string | null;
};

export type OrganizationOption = {
  id: string;
  name: string;
};

export type FiscalPeriodsView = {
  periods: FiscalPeriodRow[];
  organizations: OrganizationOption[];
  organizationId: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  canClose: boolean;
  status: "ready" | "session" | "forbidden" | "unavailable" | "choose";
  message: string;
};

type PeriodForm = {
  id: string;
  organizationId: string;
  name: string;
  startDate: string;
  endDate: string;
};

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100";

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function FiscalDatePicker({
  value,
  onChange,
  min,
  disabled,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  disabled?: boolean;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  function openPicker() {
    if (disabled) return;

    const element = input.current;
    if (!element) return;

    element.focus();

    try {
      element.showPicker();
    } catch {
      element.focus();
    }
  }

  return (
    <div className="relative mt-2">
      <input
        ref={input}
        type="date"
        required
        aria-label={label}
        value={value}
        min={min}
        disabled={disabled}
        onClick={openPicker}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} cursor-pointer pr-12 [&::-webkit-calendar-picker-indicator]:opacity-0`}
      />

      <button
        type="button"
        disabled={disabled}
        onClick={openPicker}
        aria-label={`Pilih ${label.toLowerCase()}`}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg border-l border-slate-200 bg-slate-50 text-sky-600 transition hover:bg-sky-100 disabled:opacity-50"
      >
        <CalendarDays size={19} />
      </button>
    </div>
  );
}

export function FiscalPeriodsClient({
  periods,
  organizations,
  organizationId,
  isSuperAdmin,
  canManage,
  canClose,
  status,
  message,
}: FiscalPeriodsView) {
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<PeriodForm | null>(null);
  const [formError, setFormError] = useState("");

  const dialog = useRef<HTMLDialogElement>(null);
  const requestLock = useRef(false);

  const ready = status === "ready";

  const writable = ready && canManage && !!organizationId;

  const closable = ready && canClose && !!organizationId;

  const currentForm =
    writable && form?.organizationId === organizationId ? form : null;

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return periods.filter((period) => {
      const matchesSearch =
        period.name.toLowerCase().includes(keyword) ||
        period.startDate.includes(keyword) ||
        period.endDate.includes(keyword);

      const matchesStatus = filter === "ALL" || period.status === filter;

      return matchesSearch && matchesStatus;
    });
  }, [periods, search, filter]);

  const stats = [
    {
      title: "TOTAL PERIODE",
      value: periods.length,
      icon: CalendarDays,
    },
    {
      title: "PERIODE TERBUKA",
      value: periods.filter((p) => p.status === "OPEN").length,
      icon: Unlock,
    },
    {
      title: "PERIODE TERTUTUP",
      value: periods.filter((p) => p.status === "CLOSED").length,
      icon: Lock,
    },
  ];

  function openForm(period?: FiscalPeriodRow) {
    if (!writable || requestLock.current) return;
    if (period && period.status !== "OPEN") return;

    setFormError("");

    setForm({
      id: period?.id ?? "",
      organizationId,
      name: period?.name ?? "",
      startDate: period?.startDate ?? "",
      endDate: period?.endDate ?? "",
    });

    if (!dialog.current?.open) {
      dialog.current?.showModal();
    }
  }

  function closeForm() {
    dialog.current?.close();
    setForm(null);
    setFormError("");
  }

  async function mutate(path: string, method: "POST" | "PATCH", body?: object) {
    const supabase = createClient();

    const { data, error } = await supabase.auth.getSession();

    const token = data.session?.access_token;

    if (error || !token) {
      throw new Error("Sesi berakhir. Silakan login kembali.");
    }

    const base = (
      process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000/api/v1"
    ).replace(/\/+$/, "");

    const response = await fetch(
      `${base}/organizations/${encodeURIComponent(organizationId)}/fiscal-periods${path}`,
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
      const errorMessage = Array.isArray(result?.message)
        ? result.message.join(", ")
        : result?.message;

      throw new Error(
        typeof errorMessage === "string"
          ? errorMessage
          : `Permintaan gagal (HTTP ${response.status}).`,
      );
    }

    return result;
  }

  async function savePeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!currentForm || requestLock.current) return;

    setFormError("");

    if (currentForm.name.trim().length < 2) {
      setFormError("Nama periode minimal 2 karakter.");
      return;
    }

    if (currentForm.startDate > currentForm.endDate) {
      setFormError("Tanggal berakhir tidak boleh sebelum tanggal mulai.");
      return;
    }

    requestLock.current = true;
    setBusy(true);

    try {
      const body = {
        name: currentForm.name.trim(),
        startDate: currentForm.startDate,
        endDate: currentForm.endDate,
      };

      await mutate(
        currentForm.id ? `/${encodeURIComponent(currentForm.id)}` : "",
        currentForm.id ? "PATCH" : "POST",
        body,
      );

      closeForm();
      router.refresh();

      await Swal.fire({
        icon: "success",
        title: "Berhasil",
        text: "Periode fiskal berhasil disimpan.",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Gagal menyimpan periode fiskal.",
      );
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  async function closePeriod(period: FiscalPeriodRow) {
    if (!closable || requestLock.current || period.status !== "OPEN") {
      return;
    }

    requestLock.current = true;
    setBusy(true);

    try {
      const confirmation = await Swal.fire({
        icon: "warning",
        title: "Tutup periode fiskal?",
        text: `${period.name} akan dikunci. Periode tertutup tidak dapat diedit melalui fitur biasa.`,
        showCancelButton: true,
        confirmButtonText: "Tutup Periode",
        cancelButtonText: "Batal",
        confirmButtonColor: "#dc2626",
      });

      if (!confirmation.isConfirmed) return;

      const result = await mutate(
        `/${encodeURIComponent(period.id)}/close`,
        "PATCH",
      );

      router.refresh();

      if (result?.status !== "CLOSED") {
        throw new Error(
          "Respons penutupan belum dapat diverifikasi. Muat ulang halaman.",
        );
      }

      await Swal.fire({
        icon: "success",
        title: "Periode Ditutup",
        text: "Status periode fiskal berhasil diperbarui.",
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "Penutupan tidak dapat dikonfirmasi",
        text: error instanceof Error ? error.message : "Terjadi kesalahan.",
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 text-slate-800">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-widest text-slate-400">
            LEDGERCORE / ACCOUNTING
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Periode Fiskal
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Pengelolaan periode pencatatan dan penutupan buku akuntansi.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-semibold hover:bg-slate-50"
        >
          Dashboard <ArrowRight size={15} />
        </Link>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label
          htmlFor="fiscal-organization"
          className="mb-2 block text-xs font-bold text-slate-600"
        >
          Organisasi
        </label>

        {isSuperAdmin ? (
          <select
            id="fiscal-organization"
            value={organizationId}
            disabled={busy}
            onChange={(event) => {
              closeForm();

              router.push(
                `/fiscal-periods?organizationId=${encodeURIComponent(event.target.value)}`,
              );
            }}
            className={`${inputClass} max-w-xl`}
          >
            {!organizations.length && (
              <option value="">Tidak ada organisasi</option>
            )}

            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-slate-600">
            Organisasi sesuai keanggotaan akun Anda.
          </p>
        )}
      </section>

      {!ready && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          <CircleAlert size={20} className="shrink-0" />
          <p>{message}</p>
        </div>
      )}

      {ready && (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            {stats.map(({ title, value, icon: Icon }) => (
              <article
                key={title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold tracking-widest text-slate-400">
                    {title}
                  </p>
                  <Icon size={20} className="text-sky-600" />
                </div>

                <p className="mt-4 text-3xl font-bold text-slate-800">
                  {value}
                </p>
              </article>
            ))}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2 className="font-bold">Daftar Periode Fiskal</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Data aktual dari NestJS API
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-label="Muat ulang periode"
                  disabled={busy}
                  onClick={() => router.refresh()}
                  className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
                >
                  <RefreshCw size={16} />
                </button>

                {writable && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openForm()}
                    className="rounded-lg bg-sky-600 px-4 py-3 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    + Tambah Periode
                  </button>
                )}

                {!writable && !closable && (
                  <span className="rounded-lg bg-slate-100 px-3 py-3 text-xs font-semibold">
                    Mode baca
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-[1fr_190px]">
              <div className="relative">
                <Search
                  size={17}
                  className="absolute left-3 top-3.5 text-slate-400"
                />

                <input
                  aria-label="Cari periode fiskal"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Cari nama atau tanggal periode..."
                  className={`${inputClass} pl-10`}
                />
              </div>

              <select
                aria-label="Filter status"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className={inputClass}
              >
                <option value="ALL">Semua status</option>
                <option value="OPEN">Terbuka</option>
                <option value="CLOSED">Tertutup</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Nama periode</th>
                    <th className="px-5 py-4">Tanggal mulai</th>
                    <th className="px-5 py-4">Tanggal akhir</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Aksi</th>
                  </tr>
                </thead>

                

                <tbody className="divide-y divide-slate-100">
                  {filtered.map((period) => (
                    <tr key={period.id} className="hover:bg-slate-50">
                      <td className="px-5 py-5 font-semibold">{period.name}</td>

                      <td className="px-5 py-5">
                        {formatDate(period.startDate)}
                      </td>

                      <td className="px-5 py-5">
                        {formatDate(period.endDate)}
                      </td>

                      <td className="px-5 py-5">
                        <span
                          className={
                            period.status === "OPEN"
                              ? "rounded-full bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700"
                              : "rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-600"
                          }
                        >
                          {period.status === "OPEN" ? "Terbuka" : "Tertutup"}
                        </span>
                      </td>

                      <td className="px-5 py-5">
                        <div className="flex items-center gap-2">
                          {period.status === "OPEN" && writable && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openForm(period)}
                              className="rounded-md border border-sky-200 px-3 py-2 font-semibold text-sky-700 disabled:opacity-50"
                            >
                              Edit
                            </button>
                          )}

                          {period.status === "OPEN" && closable && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => closePeriod(period)}
                              className="rounded-md border border-red-200 px-3 py-2 font-semibold text-red-600 disabled:opacity-50"
                            >
                              Tutup
                            </button>
                          )}

                          {period.status === "CLOSED" && (
                            <span className="inline-flex items-center gap-2 text-slate-400">
                              <Lock size={14} /> Terkunci
                            </span>
                          )}

                          {period.status === "OPEN" &&
                            !writable &&
                            !closable && (
                              <span className="text-slate-400">Lihat saja</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!filtered.length && (
              <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
                <CalendarDays size={36} className="text-slate-300" />

                <h3 className="text-sm font-bold text-slate-600">
                  {periods.length
                    ? "Tidak ada hasil pencarian"
                    : "Belum ada periode fiskal"}
                </h3>

                <p className="text-xs text-slate-400">
                  {periods.length
                    ? "Sesuaikan pencarian atau filter."
                    : "Periode fiskal akan muncul setelah ditambahkan."}
                </p>
              </div>
            )}

            <footer className="border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
              Menampilkan {filtered.length} dari {periods.length} periode
            </footer>
          </section>
        </>
      )}

      <dialog
        ref={dialog}
        aria-labelledby="fiscal-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          if (!requestLock.current) closeForm();
        }}
        className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-6 text-slate-800 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
      >
        {currentForm && (
          <>
            <h2 id="fiscal-dialog-title" className="text-xl font-bold">
              {currentForm.id ? "Edit Periode Fiskal" : "Tambah Periode Fiskal"}
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Tentukan rentang waktu pencatatan akuntansi.
            </p>

            <form onSubmit={savePeriod} className="mt-6 space-y-5">
              <label className="block text-sm font-semibold">
                Nama periode
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  disabled={busy}
                  value={currentForm.name}
                  onChange={(event) =>
                    setForm({
                      ...currentForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="Desember 2026"
                  className={`${inputClass} mt-2`}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">
                  Tanggal mulai
                  <FiscalDatePicker
                    label="Tanggal mulai"
                    disabled={busy}
                    value={currentForm.startDate}
                    onChange={(value) =>
                      setForm({
                        ...currentForm,
                        startDate: value,
                        endDate:
                          currentForm.endDate < value
                            ? ""
                            : currentForm.endDate,
                      })
                    }
                  />
                </label>

                <label className="block text-sm font-semibold">
                  Tanggal berakhir
                  <FiscalDatePicker
                    label="Tanggal berakhir"
                    disabled={busy}
                    min={currentForm.startDate || undefined}
                    value={currentForm.endDate}
                    onChange={(value) =>
                      setForm({
                        ...currentForm,
                        endDate: value,
                      })
                    }
                  />
                </label>
              </div>

              <div className="rounded-lg border border-sky-100 bg-sky-50 p-4 text-xs leading-6 text-sky-800">
                Periode baru akan berstatus terbuka. Rentang tanggal tidak boleh
                bertumpang tindih dengan periode lain dalam organisasi yang
                sama.
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                >
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={closeForm}
                  className="rounded-lg border border-slate-200 px-5 py-3 text-sm font-semibold"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-sky-600 px-5 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {busy ? "Memproses..." : "Simpan Periode"}
                </button>
              </div>
            </form>
          </>
        )}
      </dialog>
    </div>
  );
}
