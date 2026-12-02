BEGIN;

SET LOCAL search_path TO public;

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "AccountNormalBalance" AS ENUM ('DEBIT', 'CREDIT');

-- CreateTable
CREATE TABLE "chart_of_accounts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" "AccountType" NOT NULL,
    "normal_balance" "AccountNormalBalance" NOT NULL,
    "parent_id" UUID,
    "is_group" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chart_of_accounts_organization_id_type_is_active_idx" ON "chart_of_accounts"("organization_id", "type", "is_active");

-- CreateIndex
CREATE INDEX "chart_of_accounts_organization_id_parent_id_idx" ON "chart_of_accounts"("organization_id", "parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_organization_id_code_key" ON "chart_of_accounts"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "chart_of_accounts_id_organization_id_key" ON "chart_of_accounts"("id", "organization_id");

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_parent_id_organization_id_fkey" FOREIGN KEY ("parent_id", "organization_id") REFERENCES "chart_of_accounts"("id", "organization_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Security: protect Supabase Data API access
ALTER TABLE public.chart_of_accounts
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.chart_of_accounts
    FROM PUBLIC, anon, authenticated;

COMMIT;
