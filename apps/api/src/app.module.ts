import { TrialBalanceModule } from './modules/accounting/trial-balance/trial-balance.module.js';
import { GeneralLedgerModule } from './modules/accounting/general-ledger/general-ledger.module.js';
import { JournalEntriesModule } from './modules/accounting/journal-entries/journal-entries.module.js';
import { FiscalPeriodsModule } from './modules/accounting/fiscal-periods/fiscal-periods.module.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';
import { PrismaModule } from './infrastructure/prisma/prisma.module.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { ChartOfAccountsModule } from './modules/accounting/chart-of-accounts/chart-of-accounts.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(process.cwd(), 'apps/api/.env'),
        resolve(process.cwd(), '.env'),
      ],
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    OrganizationsModule,
    UsersModule,
    ChartOfAccountsModule,
    FiscalPeriodsModule,
    JournalEntriesModule,
    GeneralLedgerModule,
    TrialBalanceModule,
  ],
})
export class AppModule {}
