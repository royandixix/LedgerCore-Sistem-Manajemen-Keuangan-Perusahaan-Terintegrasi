type LedgerAccount = {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: 'DEBIT' | 'CREDIT';
  isActive: boolean;
  openingBalance: string;
  totalDebit: string;
  totalCredit: string;
  endingBalance: string;
};

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

function cents(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);

  if (!match) {
    throw new Error('Invalid ledger monetary value.');
  }

  const amount =
    BigInt(match[2]) * HUNDRED +
    BigInt((match[3] ?? '').padEnd(2, '0'));

  return match[1] === '-' ? -amount : amount;
}

function decimal(value: bigint): string {
  const negative = value < ZERO;
  const amount = negative ? -value : value;

  return (
    (negative ? '-' : '') +
    (amount / HUNDRED).toString() +
    '.' +
    (amount % HUNDRED).toString().padStart(2, '0')
  );
}

function splitBalance(value: bigint) {
  return {
    debit: value > ZERO ? value : ZERO,
    credit: value < ZERO ? -value : ZERO,
  };
}

export function buildTrialBalance(accounts: LedgerAccount[]) {
  let openingDebit = ZERO;
  let openingCredit = ZERO;
  let movementDebit = ZERO;
  let movementCredit = ZERO;
  let closingDebit = ZERO;
  let closingCredit = ZERO;

  const rows = accounts.map((account) => {
    const direction =
      account.normalBalance === 'DEBIT'
        ? BigInt(1)
        : BigInt(-1);

    const opening = cents(account.openingBalance) * direction;
    const debit = cents(account.totalDebit);
    const credit = cents(account.totalCredit);
    const closing = cents(account.endingBalance) * direction;

    if (
      debit < ZERO ||
      credit < ZERO ||
      opening + debit - credit !== closing
    ) {
      throw new Error(
        'Ledger balance consistency check failed.',
      );
    }

    const start = splitBalance(opening);
    const end = splitBalance(closing);

    openingDebit += start.debit;
    openingCredit += start.credit;

    movementDebit += debit;
    movementCredit += credit;

    closingDebit += end.debit;
    closingCredit += end.credit;

    return {
      id: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      normalBalance: account.normalBalance,
      isActive: account.isActive,

      openingDebit: decimal(start.debit),
      openingCredit: decimal(start.credit),

      movementDebit: decimal(debit),
      movementCredit: decimal(credit),

      closingDebit: decimal(end.debit),
      closingCredit: decimal(end.credit),
    };
  });

  return {
    accounts: rows,

    totals: {
      openingDebit: decimal(openingDebit),
      openingCredit: decimal(openingCredit),
      movementDebit: decimal(movementDebit),
      movementCredit: decimal(movementCredit),
      closingDebit: decimal(closingDebit),
      closingCredit: decimal(closingCredit),
    },

    openingDifference: decimal(
      openingDebit - openingCredit,
    ),

    movementDifference: decimal(
      movementDebit - movementCredit,
    ),

    closingDifference: decimal(
      closingDebit - closingCredit,
    ),

    isBalanced:
      openingDebit === openingCredit &&
      movementDebit === movementCredit &&
      closingDebit === closingCredit,
  };
}
