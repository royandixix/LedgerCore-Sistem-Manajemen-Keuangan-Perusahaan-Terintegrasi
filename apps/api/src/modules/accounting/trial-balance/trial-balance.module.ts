import { Module } from '@nestjs/common';

import { AuthModule } from '../../auth/auth.module.js';

import { GeneralLedgerModule } from '../general-ledger/general-ledger.module.js';

import { TrialBalanceController } from './trial-balance.controller.js';

import { TrialBalanceService } from './trial-balance.service.js';

@Module({
  imports: [
    AuthModule,
    GeneralLedgerModule,
  ],
  controllers: [TrialBalanceController],
  providers: [TrialBalanceService],
  exports: [TrialBalanceService],
})
export class TrialBalanceModule {}
