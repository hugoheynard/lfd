import type {
  FolieEventLedgerRateAccount,
  FolieEventLedgerSettings,
  SetFolieEventLedgerSettingsPayload,
} from '@lfd/backoffice-contracts';

/** Les comptes communs proposés à une société sans réglages (ceux que l'API prend par défaut). */
const PROPOSED_PERSON_ACCOUNT = 'FEPART';
const PROPOSED_BUSINESS_ACCOUNT = 'FEPRO';

/** Deux décimales : l'API compare les taux au centième. */
const RATE = /^\d{1,3}(?:[.,]\d{1,2})?$/u;

/** Un taux et ses deux comptes, tels que saisis. */
export interface RateDraft {
  readonly rate: string;
  readonly salesAccount: string;
  readonly vatAccount: string;
}

export interface LedgerDraft {
  readonly journalCode: string;
  readonly personAccount: string;
  readonly businessAccount: string;
  readonly rates: readonly RateDraft[];
}

export const EMPTY_RATE: RateDraft = { rate: '', salesAccount: '', vatAccount: '' };

/** « 5,5 » → 5.5 ; `null` si illisible. */
export function ratePercentOf(raw: string): number | null {
  const text = raw.replace(/[\s%]/gu, '');
  return RATE.test(text) ? Number(text.replace(',', '.')) : null;
}

/** 5.5 → « 5,5 ». */
export function rateLabel(ratePercent: number): string {
  return String(ratePercent).replace('.', ',');
}

/** Les réglages posés, ou une page neuve : le journal et les comptes par taux ne s'inventent pas. */
export function ledgerDraftOf(settings: FolieEventLedgerSettings | null): LedgerDraft {
  if (settings === null) {
    return {
      journalCode: '',
      personAccount: PROPOSED_PERSON_ACCOUNT,
      businessAccount: PROPOSED_BUSINESS_ACCOUNT,
      rates: [EMPTY_RATE],
    };
  }
  const { journalCode, personAccount, businessAccount } = settings;
  return { journalCode, personAccount, businessAccount, rates: rateDrafts(settings) };
}

/** Une ligne par taux, les deux comptes côte à côte. */
function rateDrafts({
  salesAccounts,
  vatAccounts,
}: FolieEventLedgerSettings): readonly RateDraft[] {
  const rates = [
    ...new Set([...salesAccounts, ...vatAccounts].map(({ ratePercent }) => ratePercent)),
  ];
  const accountAt = (accounts: readonly FolieEventLedgerRateAccount[], rate: number): string =>
    accounts.find(({ ratePercent }) => ratePercent === rate)?.account ?? '';
  return rates.length === 0
    ? [EMPTY_RATE]
    : rates.map((rate) => ({
        rate: rateLabel(rate),
        salesAccount: accountAt(salesAccounts, rate),
        vatAccount: accountAt(vatAccounts, rate),
      }));
}

const isBlank = ({ rate, salesAccount, vatAccount }: RateDraft): boolean =>
  [rate, salesAccount, vatAccount].every((text) => text.trim() === '');

/**
 * Ce qui part, ou `null` s'il manque quelque chose. Une ligne vide s'ignore ;
 * un compte vide ne part pas. Le format des codes et les doublons se jugent à
 * l'API, dans ses mots.
 */
export function ledgerPayloadOf(draft: LedgerDraft): SetFolieEventLedgerSettingsPayload | null {
  const journalCode = draft.journalCode.trim();
  const personAccount = draft.personAccount.trim();
  const businessAccount = draft.businessAccount.trim();
  const rows = draft.rates
    .filter((row) => !isBlank(row))
    .map((row) => ({
      ratePercent: ratePercentOf(row.rate),
      sales: row.salesAccount.trim(),
      vat: row.vatAccount.trim(),
    }));
  if ([journalCode, personAccount, businessAccount].includes('')) {
    return null;
  }
  const salesAccounts: FolieEventLedgerRateAccount[] = [];
  const vatAccounts: FolieEventLedgerRateAccount[] = [];
  for (const { ratePercent, sales, vat } of rows) {
    if (ratePercent === null || (sales === '' && vat === '')) {
      return null;
    }
    if (sales !== '') {
      salesAccounts.push({ ratePercent, account: sales });
    }
    if (vat !== '') {
      vatAccounts.push({ ratePercent, account: vat });
    }
  }
  return { journalCode, personAccount, businessAccount, salesAccounts, vatAccounts };
}
