export const ACCOUNT_TYPES = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'REVENUE',
  'EXPENSE',
] as const;

export type AccountType =
  (typeof ACCOUNT_TYPES)[number];

export type NormalBalance =
  | 'DEBIT'
  | 'CREDIT';

export type AccountDraft = {
  code: string;
  name: string;
  type: AccountType;
  parentCode?: string | null;
  isGroup?: boolean;
};

const NORMAL_BALANCE: Record<
  AccountType,
  NormalBalance
> = {
  ASSET: 'DEBIT',
  LIABILITY: 'CREDIT',
  EQUITY: 'CREDIT',
  REVENUE: 'CREDIT',
  EXPENSE: 'DEBIT',
};

export function normalizeAccountCode(
  code: string,
): string {
  return code.trim().toUpperCase();
}

export function normalBalanceFor(
  type: AccountType,
): NormalBalance {
  return NORMAL_BALANCE[type];
}

export function validateAccountDraft(
  draft: AccountDraft,
): string[] {
  const errors: string[] = [];

  const code = normalizeAccountCode(draft.code);
  const name = draft.name.trim();

  if (
    code.length < 1 ||
    code.length > 32 ||
    !/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/.test(code)
  ) {
    errors.push('INVALID_ACCOUNT_CODE');
  }

  if (name.length < 2 || name.length > 120) {
    errors.push('INVALID_ACCOUNT_NAME');
  }

  if (!ACCOUNT_TYPES.includes(draft.type)) {
    errors.push('INVALID_ACCOUNT_TYPE');
  }

  if (draft.parentCode != null) {
    const parent = normalizeAccountCode(
      draft.parentCode,
    );

    if (parent === code) {
      errors.push('ACCOUNT_CANNOT_PARENT_ITSELF');
    }

    if (
      !parent ||
      parent.length > 32 ||
      !/^[A-Z0-9]+(?:[._-][A-Z0-9]+)*$/.test(parent)
    ) {
      errors.push('INVALID_PARENT_CODE');
    }
  }

  return errors;
}

export function canPostToAccount(
  account: {
    isActive: boolean;
    isGroup: boolean;
  },
): boolean {
  return account.isActive && !account.isGroup;
}
