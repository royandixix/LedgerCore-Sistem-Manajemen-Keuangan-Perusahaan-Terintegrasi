import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';

import { FiscalPeriodsController } from './fiscal-periods.controller.js';
import { FiscalPeriodsService } from './fiscal-periods.service.js';

@Module({
  imports: [AuthModule],
  controllers: [FiscalPeriodsController],
  providers: [FiscalPeriodsService],
  exports: [FiscalPeriodsService],
})
export class FiscalPeriodsModule {}
