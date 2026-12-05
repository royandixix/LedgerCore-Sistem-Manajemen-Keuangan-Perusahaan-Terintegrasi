BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "FiscalPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "fiscal_periods" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "FiscalPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMPTZ(6),
    "closed_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fiscal_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fiscal_periods_organization_id_status_idx" ON "fiscal_periods"("organization_id", "status");

-- CreateIndex
CREATE INDEX "fiscal_periods_organization_id_start_date_end_date_idx" ON "fiscal_periods"("organization_id", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_periods_organization_id_name_key" ON "fiscal_periods"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_periods_id_organization_id_key" ON "fiscal_periods"("id", "organization_id");

-- AddForeignKey
ALTER TABLE "fiscal_periods" ADD CONSTRAINT "fiscal_periods_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE EXTENSION IF NOT EXISTS btree_gist
WITH SCHEMA extensions;

SET LOCAL search_path TO public, extensions;

ALTER TABLE public.fiscal_periods
ADD CONSTRAINT fiscal_periods_valid_date_range
CHECK (start_date <= end_date);

ALTER TABLE public.fiscal_periods
ADD CONSTRAINT fiscal_periods_valid_close_state
CHECK (
    (
        status = 'OPEN'
        AND closed_at IS NULL
        AND closed_by IS NULL
    )
    OR
    (
        status = 'CLOSED'
        AND closed_at IS NOT NULL
        AND closed_by IS NOT NULL
    )
);

ALTER TABLE public.fiscal_periods
ADD CONSTRAINT fiscal_periods_no_overlap
EXCLUDE USING gist (
    organization_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
);

ALTER TABLE public.fiscal_periods
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.fiscal_periods
FROM PUBLIC, anon, authenticated;

COMMIT;
