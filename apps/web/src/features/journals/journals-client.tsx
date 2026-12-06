"use client";

import {
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Swal from "sweetalert2";

import {
  BookOpen,
  FilePen,
  CheckCircle,
  Search,
  Plus,
  Trash2,
  CalendarDays,
  RefreshCw,
  CircleAlert,
  Eye,
  Pencil,
  X,
} from "lucide-react";

export type JournalAccount = {
  id: string;
  code: string;
  name: string;
};

export type JournalPeriod = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
};

type JournalLine = {
  id: string;
  accountId: string;
  lineNo: number;
  debit: string;
  credit: string;
  account: JournalAccount;
};

export type JournalRow = {
  id: string;
  organizationId: string;
  fiscalPeriodId: string;
  number: string;
  entryDate: string;
  updatedAt: string;
  description: string;
  status: "DRAFT" | "POSTED";
  lines: JournalLine[];
};

export type JournalView = {
  journals: JournalRow[];
  accounts: JournalAccount[];
  periods: JournalPeriod[];
  organizations: { id: string; name: string }[];
  organizationId: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  canPost: boolean;
  status: "ready" | "session" | "forbidden" | "unavailable" | "choose";
  message: string;
  referenceError: string;
};

type DraftLine = {
  key: string;
  accountId: string;
  debit: string;
  credit: string;
};

type Draft = {
  id: string;
  fiscalPeriodId: string;
  entryDate: string;
  description: string;
  lines: DraftLine[];
};

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const MAX_AMOUNT = BigInt("99999999999999999999");

const inputClass =
  "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50";

function money(value: string): bigint | null {
  if (!/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/.test(value)) {
    return null;
  }

  const [whole, fraction = ""] = value.split(".");

  return (
    BigInt(whole) * HUNDRED +
    BigInt(fraction.padEnd(2, "0"))
  );
}

function formatMoney(value: bigint) {
  const whole = value / HUNDRED;
  const fraction = (value % HUNDRED)
    .toString()
    .padStart(2, "0");

  return new Intl.NumberFormat("id-ID").format(whole)
    + "," + fraction;
}

function totals(lines: { debit: string; credit: string }[]) {
  let debit = ZERO;
  let credit = ZERO;
  let valid = true;

  for (const line of lines) {
    const d = money(line.debit || "0");
    const c = money(line.credit || "0");

    if (d === null || c === null) {
      valid = false;
      continue;
    }

    if (
      (d > ZERO && c > ZERO) ||
      (d === ZERO && c === ZERO)
    ) {
      valid = false;
    }

    debit += d;
    credit += c;
  }

  const balanced =
    valid &&
    debit > ZERO &&
    debit === credit &&
    debit <= MAX_AMOUNT &&
    credit <= MAX_AMOUNT;

  return { debit, credit, balanced, valid };
}

function today() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value.slice(0, 10) + "T00:00:00Z"));
}

function DateInput({
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  value: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  function openPicker() {
    const input = ref.current;

    if (!input || input.disabled) return;

    input.focus();

    try {
      input.showPicker();
    } catch {
      // Native date input remains available.
    }
  }

  return (
    <div className="relative">
      <input
        ref={ref}
        type="date"
        aria-label="Tanggal transaksi"
        required
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} cursor-pointer pr-12 [&::-webkit-calendar-picker-indicator]:opacity-0`}
      />

      <button
        type="button"
        disabled={disabled}
        onClick={openPicker}
        aria-label="Buka kalender"
        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-sky-600"
      >
        <CalendarDays size={19} />
      </button>
    </div>
  );
}

function StatusPill({ status }: { status: JournalRow["status"] }) {
  return (
    <span className={
      status === "POSTED"
        ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
        : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700"
    }>
      {status === "POSTED" ? "Posted" : "Draft"}
    </span>
  );
}

export function JournalsClient({
  journals,
  accounts,
  periods,
  organizations,
  organizationId,
  isSuperAdmin,
  canManage,
  canPost,
  status,
  message,
  referenceError,
}: JournalView) {
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();

  const requestLock = useRef(false);
  const nextKey = useRef(0);

  const writable =
    status === "ready" &&
    canManage &&
    !referenceError;

  const available =
    writable &&
    accounts.length >= 2 &&
    periods.length > 0;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return journals.filter((row) =>
      (filter === "ALL" || row.status === filter) &&
      (
        row.number.toLowerCase().includes(query) ||
        row.description.toLowerCase().includes(query) ||
        row.lines.some((line) =>
          `${line.account.code} ${line.account.name}`
            .toLowerCase()
            .includes(query)
        )
      )
    );
  }, [journals, search, filter]);

  const draftCount =
    journals.filter((row) => row.status === "DRAFT").length;

  const postedCount =
    journals.filter((row) => row.status === "POSTED").length;

  const selected =
    journals.find((row) => row.id === selectedId);

  const activePeriod =
    periods.find((period) => period.id === form?.fiscalPeriodId);

  const original =
    journals.find((row) => row.id === form?.id);

  const balance = totals(form?.lines ?? []);

  const dateValid = Boolean(
    form &&
    activePeriod &&
    form.entryDate >= activePeriod.startDate &&
    form.entryDate <= activePeriod.endDate &&
    (
      !original ||
      form.entryDate.slice(0, 7) === original.entryDate.slice(0, 7)
    )
  );

  const validForm = Boolean(
    writable &&
    form &&
    (!form.id || original?.status === "DRAFT") &&
    form.description.trim().length >= 2 &&
    form.description.trim().length <= 500 &&
    form.lines.length >= 2 &&
    form.lines.length <= 200 &&
    form.lines.every((line) =>
      accounts.some((account) => account.id === line.accountId)
    ) &&
    balance.balanced &&
    dateValid
  );

  function newLine(): DraftLine {
    nextKey.current += 1;

    return {
      key: String(nextKey.current),
      accountId: "",
      debit: "",
      credit: "",
    };
  }

  function openForm(row?: JournalRow) {
    if (!available || busy || pending) return;

    if (row) {
      if (row.status !== "DRAFT") return;

      if (!periods.some((period) =>
        period.id === row.fiscalPeriodId
      )) return;

      setForm({
        id: row.id,
        fiscalPeriodId: row.fiscalPeriodId,
        entryDate: row.entryDate.slice(0, 10),
        description: row.description,
        lines: row.lines.map((line) => ({
          key: line.id,
          accountId: line.accountId,
          debit: money(line.debit) === ZERO ? "" : line.debit,
          credit: money(line.credit) === ZERO ? "" : line.credit,
        })),
      });

      return;
    }

    const currentDate = today();

    const period = periods.find((row) =>
      currentDate >= row.startDate &&
      currentDate <= row.endDate
    ) ?? periods[0];

    setForm({
      id: "",
      fiscalPeriodId: period.id,
      entryDate:
        currentDate >= period.startDate &&
        currentDate <= period.endDate
          ? currentDate
          : period.startDate,
      description: "",
      lines: [newLine(), newLine()],
    });
  }

  function changePeriod(id: string) {
    const period = periods.find((item) => item.id === id);

    if (!period) return;

    setForm((old) => old ? {
      ...old,
      fiscalPeriodId: id,
      entryDate:
        old.entryDate >= period.startDate &&
        old.entryDate <= period.endDate
          ? old.entryDate
          : period.startDate,
    } : null);
  }

  function updateLine(
    key: string,
    field: "accountId" | "debit" | "credit",
    value: string,
  ) {
    setForm((old) => old ? {
      ...old,
      lines: old.lines.map((line) => {
        if (line.key !== key) return line;

        return {
          ...line,
          [field]: value,
          ...(field === "debit" && value ? { credit: "" } : {}),
          ...(field === "credit" && value ? { debit: "" } : {}),
        };
      }),
    } : null);
  }

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!form || !validForm || requestLock.current || pending) {
      return;
    }

    requestLock.current = true;
    setBusy(true);

    try {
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

      const path = form.id
        ? `/${encodeURIComponent(form.id)}`
        : "";

      const response = await fetch(
        `${base}/organizations/${encodeURIComponent(organizationId)}/journals${path}`,
        {
          method: form.id ? "PATCH" : "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fiscalPeriodId: form.fiscalPeriodId,
            entryDate: form.entryDate,
            description: form.description.trim(),
            lines: form.lines.map((line) => ({
              accountId: line.accountId,
              debit: line.debit || "0",
              credit: line.credit || "0",
            })),
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        },
      );

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        const detail = result?.message;

        throw new Error(
          Array.isArray(detail)
            ? detail.join("\n")
            : typeof detail === "string"
              ? detail
              : `Penyimpanan gagal (HTTP ${response.status}).`
        );
      }

      if (
        !result ||
        typeof result.id !== "string" ||
        result.status !== "DRAFT" ||
        result.organizationId !== organizationId
      ) {
        throw new Error(
          "Respons penyimpanan tidak dapat diverifikasi. Muat ulang daftar jurnal sebelum mencoba lagi."
        );
      }

      setForm(null);
      setSelectedId(result.id);
      refresh();

      await Swal.fire({
        icon: "success",
        title: "Jurnal tersimpan",
        text: "Transaksi berhasil disimpan sebagai draft.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "Penyimpanan belum terkonfirmasi",
        text: error instanceof Error
          ? error.message
          : "Muat ulang daftar jurnal sebelum mencoba lagi.",
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }


  async function postJournal(row: JournalRow) {
    if (
      !canPost ||
      status !== "ready" ||
      row.status !== "DRAFT" ||
      row.organizationId !== organizationId ||
      form ||
      busy ||
      pending ||
      requestLock.current
    ) {
      return;
    }

    requestLock.current = true;
    setBusy(true);

    try {
      const total = totals(row.lines);

      if (!total.balanced) {
        throw new Error("Jurnal belum seimbang.");
      }

      const confirmation = await Swal.fire({
        icon: "warning",
        title: "Posting jurnal?",
        text:
          `${row.number} dengan total ${formatMoney(total.debit)}. ` +
          "Jurnal tidak dapat diedit setelah diposting.",
        showCancelButton: true,
        confirmButtonText: "Ya, Posting Jurnal",
        cancelButtonText: "Batal",
        confirmButtonColor: "#0284c7",
        reverseButtons: true,
      });

      if (!confirmation.isConfirmed) return;

      const supabase = createClient();

      const { data, error } =
        await supabase.auth.getSession();

      const token = data.session?.access_token;

      if (error || !token) {
        throw new Error(
          "Sesi berakhir. Silakan login kembali.",
        );
      }

      const base = (
        process.env.NEXT_PUBLIC_API_URL ??
        "http://127.0.0.1:4000/api/v1"
      ).replace(/\/+$/, "");

      const response = await fetch(
        `${base}/organizations/${encodeURIComponent(organizationId)}` +
        `/journals/${encodeURIComponent(row.id)}/post`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            expectedUpdatedAt: row.updatedAt,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        },
      );

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        const detail = result?.message;

        throw new Error(
          Array.isArray(detail)
            ? detail.join("\n")
            : typeof detail === "string"
              ? detail
              : `Posting gagal (HTTP ${response.status}).`
        );
      }

      if (
        !result ||
        result.id !== row.id ||
        result.organizationId !== organizationId ||
        result.status !== "POSTED" ||
        typeof result.postedAt !== "string" ||
        typeof result.postedBy !== "string"
      ) {
        throw new Error(
          "Respons posting belum dapat diverifikasi. Muat ulang jurnal.",
        );
      }

      setSelectedId(row.id);
      refresh();

      await Swal.fire({
        icon: "success",
        title: "Jurnal berhasil diposting",
        text: "Jurnal telah dikunci dan tidak dapat diedit.",
        timer: 2200,
        showConfirmButton: false,
      });
    } catch (error) {
      refresh();

      await Swal.fire({
        icon: "error",
        title: "Posting belum terkonfirmasi",
        text: error instanceof Error
          ? error.message
          : "Muat ulang daftar jurnal sebelum mencoba kembali.",
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  const stats = [
    {
      label: "Total Jurnal",
      value: journals.length,
      icon: BookOpen,
      color: "bg-sky-50 text-sky-600",
    },
    {
      label: "Jurnal Draft",
      value: draftCount,
      icon: FilePen,
      color: "bg-amber-50 text-amber-600",
    },
    {
      label: "Jurnal Posted",
      value: postedCount,
      icon: CheckCircle,
      color: "bg-emerald-50 text-emerald-600",
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-600">
            Accounting Management
          </p>

          <h1 className="mt-1 text-2xl font-bold text-slate-800">
            Jurnal Umum
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Kelola transaksi dengan sistem double-entry accounting.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonClass}
            disabled={busy || pending || Boolean(form)}
            onClick={refresh}
          >
            <RefreshCw size={16} className={pending ? "animate-spin" : ""} />
            Muat ulang
          </button>

          {canManage && (
            <button
              type="button"
              className={primaryClass}
              disabled={!available || busy || pending || Boolean(form)}
              onClick={() => openForm()}
            >
              <Plus size={18} />
              Buat Jurnal
            </button>
          )}
        </div>
      </div>

      {isSuperAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="mb-2 block text-sm font-semibold text-slate-700">
            Organisasi
          </label>

          <select
            aria-label="Pilih organisasi"
            className={inputClass}
            value={organizationId}
            disabled={busy || pending || Boolean(form)}
            onChange={(event) => {
              const id = event.target.value;

              startTransition(() =>
                router.push(`/journals?organizationId=${encodeURIComponent(id)}`)
              );
            }}
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {status !== "ready" ? (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white p-6 text-sm text-slate-700">
          <CircleAlert className="shrink-0 text-amber-600" />
          {message}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {stats.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className={`inline-flex rounded-xl p-3 ${item.color}`}>
                  <item.icon size={22} />
                </div>

                <p className="mt-4 text-sm text-slate-500">
                  {item.label}
                </p>

                <p className="mt-1 text-3xl font-bold text-slate-800">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {canManage && !available && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              {referenceError ||
                "Siapkan minimal dua akun detail aktif dan satu periode fiskal terbuka pada organisasi ini."}
            </div>
          )}

          {form && (
            <form
              onSubmit={save}
              className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-800">
                    {form.id ? "Edit Jurnal Draft" : "Buat Jurnal Baru"}
                  </h2>

                  <p className="text-sm text-slate-500">
                    {original?.number ?? "Nomor jurnal dibuat otomatis."}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Tutup form"
                  disabled={busy}
                  onClick={() => setForm(null)}
                  className={buttonClass}
                >
                  <X size={18} />
                </button>
              </div>

              <fieldset disabled={busy} className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-2 text-sm font-medium text-slate-700">
                    <span>Periode Fiskal</span>

                    <select
                      className={inputClass}
                      value={form.fiscalPeriodId}
                      disabled={Boolean(form.id)}
                      onChange={(event) => changePeriod(event.target.value)}
                    >
                      {periods.map((period) => (
                        <option key={period.id} value={period.id}>
                          {period.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-2 text-sm font-medium text-slate-700">
                    <p>Tanggal Transaksi</p>

                    <DateInput
                      value={form.entryDate}
                      min={activePeriod?.startDate}
                      max={activePeriod?.endDate}
                      disabled={busy}
                      onChange={(value) =>
                        setForm((old) => old ? {
                          ...old,
                          entryDate: value,
                        } : null)
                      }
                    />
                  </div>
                </div>

                <label className="block space-y-2 text-sm font-medium text-slate-700">
                  <span>Deskripsi Transaksi</span>

                  <textarea
                    className={inputClass}
                    required
                    minLength={2}
                    maxLength={500}
                    rows={3}
                    value={form.description}
                    placeholder="Contoh: Setoran modal awal perusahaan"
                    onChange={(event) =>
                      setForm((old) => old ? {
                        ...old,
                        description: event.target.value,
                      } : null)
                    }
                  />
                </label>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="p-3">No.</th>
                        <th className="p-3">Akun</th>
                        <th className="p-3">Debit</th>
                        <th className="p-3">Kredit</th>
                        <th className="p-3">Aksi</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {form.lines.map((line, index) => (
                        <tr key={line.key}>
                          <td className="p-3 text-slate-500">
                            {index + 1}
                          </td>

                          <td className="min-w-64 p-3">
                            <select
                              aria-label={`Akun baris ${index + 1}`}
                              className={inputClass}
                              required
                              value={line.accountId}
                              onChange={(event) =>
                                updateLine(line.key, "accountId", event.target.value)
                              }
                            >
                              <option value="">Pilih akun</option>

                              {accounts.map((account) => (
                                <option key={account.id} value={account.id}>
                                  {account.code} — {account.name}
                                </option>
                              ))}
                            </select>
                          </td>

                          {(["debit", "credit"] as const).map((field) => (
                            <td key={field} className="min-w-36 p-3">
                              <input
                                aria-label={`${field} baris ${index + 1}`}
                                className={`${inputClass} text-right tabular-nums`}
                                inputMode="decimal"
                                placeholder="0"
                                maxLength={21}
                                value={line[field]}
                                onChange={(event) =>
                                  updateLine(line.key, field, event.target.value)
                                }
                              />
                            </td>
                          ))}

                          <td className="p-3">
                            <button
                              type="button"
                              aria-label={`Hapus baris ${index + 1}`}
                              disabled={form.lines.length <= 2}
                              className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-30"
                              onClick={() =>
                                setForm((old) => old ? {
                                  ...old,
                                  lines: old.lines.filter((item) =>
                                    item.key !== line.key
                                  ),
                                } : null)
                              }
                            >
                              <Trash2 size={17} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>

                    <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-800">
                      <tr>
                        <td colSpan={2} className="p-3">Total</td>
                        <td className="p-3 text-right">{formatMoney(balance.debit)}</td>
                        <td className="p-3 text-right">{formatMoney(balance.credit)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={form.lines.length >= 200}
                    className={buttonClass}
                    onClick={() => {
                      const line = newLine();

                      setForm((old) => old ? {
                        ...old,
                        lines: [...old.lines, line],
                      } : null);
                    }}
                  >
                    <Plus size={17} />
                    Tambah Baris
                  </button>

                  <span className="text-xs text-slate-500">
                    Gunakan angka tanpa pemisah ribuan, misalnya 1000000 atau 1000000.50.
                  </span>
                </div>

                <div className={
                  balance.balanced
                    ? "rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700"
                    : "rounded-lg bg-amber-50 p-4 text-sm text-amber-700"
                }>
                  <p className="font-semibold">
                    {balance.balanced
                      ? "Jurnal seimbang"
                      : "Jurnal belum valid atau belum seimbang"}
                  </p>

                  <p className="mt-1">
                    Selisih: {formatMoney(
                      balance.debit >= balance.credit
                        ? balance.debit - balance.credit
                        : balance.credit - balance.debit
                    )}
                  </p>

                  {!dateValid && (
                    <p className="mt-2">
                      Tanggal harus sesuai periode fiskal dan bulan jurnal.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => setForm(null)}
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    disabled={!validForm || busy || pending}
                    className={primaryClass}
                  >
                    {busy ? "Menyimpan..." : "Simpan Draft"}
                  </button>
                </div>
              </fieldset>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
              <div>
                <h2 className="font-semibold text-slate-800">
                  Daftar Jurnal
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Menampilkan hingga 100 jurnal terbaru.
                </p>
              </div>

              <div className="flex w-full flex-wrap gap-2 lg:w-auto">
                <div className="relative min-w-48 flex-1">
                  <Search
                    size={17}
                    className="absolute left-3 top-3 text-slate-400"
                  />

                  <input
                    aria-label="Cari jurnal"
                    className={`${inputClass} pl-10`}
                    placeholder="Cari jurnal..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>

                <select
                  aria-label="Filter status jurnal"
                  className={`${inputClass} lg:w-auto`}
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="ALL">Semua status</option>
                  <option value="DRAFT">Draft</option>
                  <option value="POSTED">Posted</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {[
                      "Nomor Jurnal",
                      "Tanggal",
                      "Deskripsi",
                      "Total Debit",
                      "Total Kredit",
                      "Status",
                      "Aksi",
                    ].map((label) => (
                      <th key={label} className="whitespace-nowrap p-4">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => {
                    const total = totals(row.lines);

                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap p-4 font-semibold text-sky-700">
                          {row.number}
                        </td>

                        <td className="whitespace-nowrap p-4 text-slate-600">
                          {dateLabel(row.entryDate)}
                        </td>

                        <td className="max-w-72 p-4 text-slate-700">
                          <span className="line-clamp-2">
                            {row.description}
                          </span>
                        </td>

                        <td className="whitespace-nowrap p-4 text-right tabular-nums">
                          {formatMoney(total.debit)}
                        </td>

                        <td className="whitespace-nowrap p-4 text-right tabular-nums">
                          {formatMoney(total.credit)}
                        </td>

                        <td className="p-4">
                          <StatusPill status={row.status} />
                        </td>

                        <td className="p-4">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              title="Detail jurnal"
                              aria-label="Detail jurnal"
                              onClick={() => setSelectedId(row.id)}
                              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                            >
                              <Eye size={17} />
                            </button>


                            {canPost && row.status === "DRAFT" && (
                              <button
                                type="button"
                                title="Posting Jurnal"
                                disabled={
                                  busy ||
                                  pending ||
                                  Boolean(form) ||
                                  !totals(row.lines).balanced
                                }
                                onClick={() => postJournal(row)}
                                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <CheckCircle size={15} />
                                Posting
                              </button>
                            )}

                            {writable && row.status === "DRAFT" && (
                              <button
                                type="button"
                                title="Edit jurnal"
                                aria-label="Edit jurnal"
                                disabled={
                                  !available ||
                                  busy ||
                                  pending ||
                                  Boolean(form) ||
                                  !periods.some((period) =>
                                    period.id === row.fiscalPeriodId
                                  )
                                }
                                onClick={() => openForm(row)}
                                className="rounded-lg border border-sky-100 p-2 text-sky-600 hover:bg-sky-50 disabled:opacity-30"
                              >
                                <Pencil size={17} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-12 text-center">
                        <BookOpen
                          size={36}
                          className="mx-auto mb-3 text-slate-300"
                        />

                        <p className="font-medium text-slate-700">
                          {journals.length ? "Jurnal tidak ditemukan" : "Belum ada jurnal"}
                        </p>

                        <p className="mt-1 text-sm text-slate-500">
                          {journals.length
                            ? "Coba ubah pencarian atau filter."
                            : "Transaksi jurnal akan ditampilkan di sini."}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-100 p-4 text-xs text-slate-500">
              Menampilkan {filtered.length} dari {journals.length} jurnal yang dimuat.
            </div>
          </div>

          {selected && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-800">
                    Detail {selected.number}
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    {dateLabel(selected.entryDate)} — {selected.description}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <StatusPill status={selected.status} />

                  <button
                    type="button"
                    aria-label="Tutup detail"
                    onClick={() => setSelectedId("")}
                    className={buttonClass}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[550px] text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-3 text-left">Akun</th>
                      <th className="p-3 text-right">Debit</th>
                      <th className="p-3 text-right">Kredit</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {selected.lines.map((line) => (
                      <tr key={line.id}>
                        <td className="p-3">
                          {line.account.code} — {line.account.name}
                        </td>

                        <td className="p-3 text-right tabular-nums">
                          {formatMoney(money(line.debit) ?? ZERO)}
                        </td>

                        <td className="p-3 text-right tabular-nums">
                          {formatMoney(money(line.credit) ?? ZERO)}
                        </td>
                      </tr>
                    ))}
                  </tbody>

                  <tfoot className="bg-slate-50 font-semibold">
                    <tr>
                      <td className="p-3">Total</td>

                      <td className="p-3 text-right">
                        {formatMoney(totals(selected.lines).debit)}
                      </td>

                      <td className="p-3 text-right">
                        {formatMoney(totals(selected.lines).credit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
