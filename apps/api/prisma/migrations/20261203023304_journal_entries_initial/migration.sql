BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "fiscal_period_id" UUID NOT NULL,
    "number" VARCHAR(64) NOT NULL,
    "entry_date" DATE NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "posted_by" UUID,
    "posted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "journal_entry_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "debit" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(20,2) NOT NULL DEFAULT 0,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "journal_entries_organization_id_entry_date_status_idx" ON "journal_entries"("organization_id", "entry_date", "status");

-- CreateIndex
CREATE INDEX "journal_entries_fiscal_period_id_organization_id_idx" ON "journal_entries"("fiscal_period_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_organization_id_number_key" ON "journal_entries"("organization_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_id_organization_id_key" ON "journal_entries"("id", "organization_id");

-- CreateIndex
CREATE INDEX "journal_lines_organization_id_account_id_idx" ON "journal_lines"("organization_id", "account_id");

-- CreateIndex
CREATE INDEX "journal_lines_journal_entry_id_organization_id_idx" ON "journal_lines"("journal_entry_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_lines_journal_entry_id_line_no_key" ON "journal_lines"("journal_entry_id", "line_no");

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_fiscal_period_id_organization_id_fkey" FOREIGN KEY ("fiscal_period_id", "organization_id") REFERENCES "fiscal_periods"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_organization_id_fkey" FOREIGN KEY ("journal_entry_id", "organization_id") REFERENCES "journal_entries"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_id_organization_id_fkey" FOREIGN KEY ("account_id", "organization_id") REFERENCES "chart_of_accounts"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;


ALTER TABLE public.journal_entries
ADD CONSTRAINT journal_entries_valid_posting_state
CHECK (
    (
        status = 'DRAFT'
        AND posted_at IS NULL
        AND posted_by IS NULL
    )
    OR
    (
        status = 'POSTED'
        AND posted_at IS NOT NULL
        AND posted_by IS NOT NULL
    )
);

ALTER TABLE public.journal_entries
ADD CONSTRAINT journal_entries_valid_description
CHECK (
    char_length(btrim(description)) BETWEEN 2 AND 500
);

ALTER TABLE public.journal_entries
ADD CONSTRAINT journal_entries_valid_number
CHECK (
    char_length(btrim(number)) BETWEEN 1 AND 64
);

ALTER TABLE public.journal_lines
ADD CONSTRAINT journal_lines_valid_line_no
CHECK (line_no BETWEEN 1 AND 200);

ALTER TABLE public.journal_lines
ADD CONSTRAINT journal_lines_valid_amount
CHECK (
    debit BETWEEN 0 AND 999999999999999999.99
    AND credit BETWEEN 0 AND 999999999999999999.99
    AND (
        (debit > 0 AND credit = 0)
        OR
        (credit > 0 AND debit = 0)
    )
);

ALTER TABLE public.journal_entries
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.journal_lines
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.journal_entries
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.journal_lines
FROM PUBLIC, anon, authenticated;

COMMIT;
