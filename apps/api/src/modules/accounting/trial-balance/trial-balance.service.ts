import { Injectable } from '@nestjs/common';

import { GeneralLedgerService } from '../general-ledger/general-ledger.service.js';

import { buildTrialBalance } from './trial-balance.domain.js';

@Injectable()
export class TrialBalanceService {
  constructor(
    private readonly ledger: GeneralLedgerService,
  ) {}

  async list(
    organizationId: string,
    fiscalPeriodId: unknown,
  ) {
    const result = await this.ledger.list(
      organizationId,
      fiscalPeriodId,
    );

    return {
      organizationId: result.organizationId,
      period: result.period,
      ...buildTrialBalance(result.accounts),
    };
  }
}
