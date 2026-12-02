import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';

import { ChartOfAccountsController } from './chart-of-accounts.controller.js';
import { ChartOfAccountsService } from './chart-of-accounts.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ChartOfAccountsController],
  providers: [ChartOfAccountsService],
})
export class ChartOfAccountsModule {}
