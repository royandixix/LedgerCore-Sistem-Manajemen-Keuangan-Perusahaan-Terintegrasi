import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  ACCOUNT_TYPES,
  canPostToAccount,
  normalBalanceFor,
  normalizeAccountCode,
  validateAccountDraft,
  type AccountDraft,
} from './accounts.domain.js';

const valid: AccountDraft = {
  code: '1100',
  name: 'Kas Operasional',
  type: 'ASSET',
};

describe('Stage 7A - Chart of Accounts Domain', () => {
  it('mendukung lima kategori akun', () => {
    expect(ACCOUNT_TYPES).toHaveLength(5);
  });

  it.each([
    ['ASSET', 'DEBIT'],
    ['LIABILITY', 'CREDIT'],
    ['EQUITY', 'CREDIT'],
    ['REVENUE', 'CREDIT'],
    ['EXPENSE', 'DEBIT'],
  ] as const)(
    '%s memiliki normal balance %s',
    (type, expected) => {
      expect(normalBalanceFor(type)).toBe(expected);
    },
  );

  it('normalisasi kode akun', () => {
    expect(
      normalizeAccountCode(' 1.a.001 ')
    ).toBe('1.A.001');
  });

  it('akun valid diterima', () => {
    expect(
      validateAccountDraft(valid)
    ).toEqual([]);
  });

  it('mendukung akun turunan', () => {
    expect(
      validateAccountDraft({
        ...valid,
        code: '1101',
        parentCode: '1100',
      })
    ).toEqual([]);
  });

  it('menolak kode kosong', () => {
    expect(
      validateAccountDraft({
        ...valid,
        code: '',
      })
    ).toContain('INVALID_ACCOUNT_CODE');
  });

  it('menolak spasi di kode akun', () => {
    expect(
      validateAccountDraft({
        ...valid,
        code: '11 00',
      })
    ).toContain('INVALID_ACCOUNT_CODE');
  });

  it('menolak karakter ilegal', () => {
    expect(
      validateAccountDraft({
        ...valid,
        code: '1100/TEST',
      })
    ).toContain('INVALID_ACCOUNT_CODE');
  });

  it('menolak nama kosong', () => {
    expect(
      validateAccountDraft({
        ...valid,
        name: '',
      })
    ).toContain('INVALID_ACCOUNT_NAME');
  });

  it('menolak akun menjadi induk sendiri', () => {
    expect(
      validateAccountDraft({
        ...valid,
        parentCode: '1100',
      })
    ).toContain(
      'ACCOUNT_CANNOT_PARENT_ITSELF',
    );
  });

  it('menolak kode induk tidak valid', () => {
    expect(
      validateAccountDraft({
        ...valid,
        parentCode: 'invalid parent',
      })
    ).toContain('INVALID_PARENT_CODE');
  });

  it('akun aktif bukan grup bisa diposting', () => {
    expect(
      canPostToAccount({
        isActive: true,
        isGroup: false,
      })
    ).toBe(true);
  });

  it('akun grup tidak bisa diposting', () => {
    expect(
      canPostToAccount({
        isActive: true,
        isGroup: true,
      })
    ).toBe(false);
  });

  it('akun nonaktif tidak bisa diposting', () => {
    expect(
      canPostToAccount({
        isActive: false,
        isGroup: false,
      })
    ).toBe(false);
  });
});
