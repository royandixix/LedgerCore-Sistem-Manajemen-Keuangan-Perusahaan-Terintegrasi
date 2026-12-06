import { Module } from '@nestjs/common';

import { AuthModule } from '../../auth/auth.module.js';

import { GeneralLedgerController } from './general-ledger.controller.js';

import { GeneralLedgerService } from './general-ledger.service.js';

@Module({
  imports: [AuthModule],
  controllers: [GeneralLedgerController],
  providers: [GeneralLedgerService],
  exports: [GeneralLedgerService],
})
export class GeneralLedgerModule {}
