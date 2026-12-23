import {
  UnbalancedLedgerDocumentError,
  UnknownVatRateInLedgerError,
} from "../errors/ledger-export-errors.js";
import { ENTITY_VAT_ACCOUNTS, accountForRate, type RateAccount } from "./ledger-accounts.js";

/** Facture (UNTDID 1001 : 380) ou avoir (381). */
export type LedgerDocumentKind = "invoice" | "credit_note";

/** La part d'un taux sur la pièce, recopiée de sa ventilation figée. */
export interface LedgerVatCategory {
  /** En pourcentage tel qu'écrit sur la pièce : `20`, `10`, `5.5`. */
  readonly ratePercent: number;
  /** Marchandises − remises + frais (livraison comprise), en centimes. */
  readonly taxableBaseCents: number;
  readonly vatCents: number;
}

/**
 * Une pièce émise, une vente à un particulier ou un de ses mouvements, telle
 * que l'export la lit — le modèle propre au service. Un avoir ou un
 * remboursement est en POSITIF : l'écriture inverse le sens, pas le signe.
 */
export interface LedgerDocument {
  readonly kind: LedgerDocumentKind;
  readonly number: string;
  /** Jour d'émission, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  /** Le compte du client (`CLAFOLIEDOUCE`), figé. */
  readonly customerAccount: string;
  /** Le libellé de chaque ligne : l'acheteur d'une pièce, le numéro d'une vente. */
  readonly label: string;
  /** Par où l'argent est venu ou doit venir (`ledger-channel.ts`) ; vide sans moyen. */
  readonly channel: string;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly categories: readonly LedgerVatCategory[];
  /**
   * Les comptes de produit de l'activité de la pièce, en vigueur à son jour
   * d'émission ; un taux absent retient la pièce.
   */
  readonly salesAccounts: readonly RateAccount[];
}

/** Une ligne d'écriture. Exactement un des deux montants est non nul… sauf la pièce à 0 €. */
export interface LedgerLine {
  readonly journal: string;
  readonly issuedOn: string;
  readonly documentNumber: string;
  readonly account: string;
  readonly label: string;
  readonly debitCents: number | null;
  readonly creditCents: number | null;
  readonly channel: string;
}

/**
 * Les lignes d'écriture de toutes ces pièces, dans l'ordre reçu. La première
 * pièce refusée refuse le lot : l'appelant écarte avant celles qu'il retient.
 *
 * @throws {UnknownVatRateInLedgerError} un taux sans compte.
 * @throws {UnbalancedLedgerDocumentError} une pièce qui ne s'équilibre pas.
 */
export function ledgerEntries(documents: readonly LedgerDocument[]): readonly LedgerLine[] {
  return documents.flatMap(documentEntries);
}

/**
 * L'écriture d'une pièce : le client au TTC, puis le produit au HT par taux,
 * puis la TVA par taux. Une ligne à zéro n'est pas écrite, sauf la ligne
 * client d'une pièce à 0 € (commande offerte) : la suite des numéros reste
 * sans trou chez le cabinet.
 */
export function documentEntries(document: LedgerDocument): readonly LedgerLine[] {
  assertBalanced(document);
  const accounts = document.categories.map((category) => categoryAccounts(document, category));
  const customerSide: Side = document.kind === "invoice" ? "debit" : "credit";
  const revenueSide: Side = customerSide === "debit" ? "credit" : "debit";
  const line = (account: string, side: Side, cents: number): LedgerLine => ({
    journal: ENTITY_VAT_ACCOUNTS.journal,
    issuedOn: document.issuedOn,
    documentNumber: document.number,
    account,
    label: document.label,
    debitCents: side === "debit" ? cents : null,
    creditCents: side === "credit" ? cents : null,
    channel: document.channel,
  });
  const sales = accounts
    .filter(({ category }) => category.taxableBaseCents !== 0)
    .map(({ sales: account, category }) => line(account, revenueSide, category.taxableBaseCents));
  const vat = accounts
    .filter(({ category }) => category.vatCents !== 0)
    .map(({ vat: account, category }) => line(account, revenueSide, category.vatCents));
  return [line(document.customerAccount, customerSide, document.totalTtcCents), ...sales, ...vat];
}

type Side = "debit" | "credit";

interface CategoryAccounts {
  readonly category: LedgerVatCategory;
  readonly sales: string;
  readonly vat: string;
}

function categoryAccounts(document: LedgerDocument, category: LedgerVatCategory): CategoryAccounts {
  const sales = accountForRate(document.salesAccounts, category.ratePercent);
  const vat = accountForRate(ENTITY_VAT_ACCOUNTS.vatByRate, category.ratePercent);
  if (sales === null || vat === null) {
    throw new UnknownVatRateInLedgerError(document.number, category.ratePercent);
  }
  return { category, sales, vat };
}

/** Σ HT = HT de la pièce, Σ TVA = TVA de la pièce, HT + TVA = TTC, au centime. */
function assertBalanced(document: LedgerDocument): void {
  const amounts = [
    document.totalHtCents,
    document.totalVatCents,
    document.totalTtcCents,
    ...document.categories.flatMap((category) => [category.taxableBaseCents, category.vatCents]),
  ];
  if (amounts.some((cents) => !Number.isSafeInteger(cents) || cents < 0)) {
    throw new UnbalancedLedgerDocumentError(
      document.number,
      "un montant n'est pas un nombre entier positif de centimes",
    );
  }
  const sum = (pick: (category: LedgerVatCategory) => number): number =>
    document.categories.reduce((total, category) => total + pick(category), 0);
  const htByRate = sum((category) => category.taxableBaseCents);
  const vatByRate = sum((category) => category.vatCents);
  if (htByRate !== document.totalHtCents) {
    throw new UnbalancedLedgerDocumentError(
      document.number,
      `HT par taux ${cents(htByRate)} ≠ HT de la pièce ${cents(document.totalHtCents)}`,
    );
  }
  if (vatByRate !== document.totalVatCents) {
    throw new UnbalancedLedgerDocumentError(
      document.number,
      `TVA par taux ${cents(vatByRate)} ≠ TVA de la pièce ${cents(document.totalVatCents)}`,
    );
  }
  if (document.totalHtCents + document.totalVatCents !== document.totalTtcCents) {
    throw new UnbalancedLedgerDocumentError(
      document.number,
      `HT ${cents(document.totalHtCents)} + TVA ${cents(document.totalVatCents)} ≠ TTC ${cents(document.totalTtcCents)}`,
    );
  }
}

function cents(value: number): string {
  return `${String(value)} centimes`;
}
