import { accountForRate, type RateAccount } from "./ledger-codes.js";
import { frenchRate } from "./ledger-errors.js";
import type { JournalLine, JournalPiece, JournalVatShare } from "./journal-piece.js";

/** Ce qu'il faut pour écrire une pièce. */
export interface JournalAccounts {
  readonly journalCode: string;
  readonly customerAccount: string;
  /** Le canal de la pièce, le même sur toutes ses lignes. */
  readonly channel: string;
  readonly salesAccounts: readonly RateAccount[];
  readonly vatAccounts: readonly RateAccount[];
}

/** Une pièce s'écrit, ou elle est retenue pour des raisons qui disent le geste. */
export type JournalWriting =
  { readonly lines: readonly JournalLine[] } | { readonly reasons: readonly string[] };

type Side = "debit" | "credit";

/**
 * **L'écriture d'une pièce** : le client au TTC, puis la vente au HT par taux,
 * puis la TVA par taux. Une facture met le client au débit ; un avoir inverse
 * le sens, les montants restent positifs. Une ligne à zéro n'est pas écrite,
 * sauf la ligne client d'une pièce à 0 € : la suite des numéros reste sans
 * trou chez le cabinet. Une pièce déséquilibrée ou un taux sans compte la
 * retient, raisons à l'appui ; elle ne bloque pas les autres.
 */
export function journalWriting(
  piece: JournalPiece,
  accounts: JournalAccounts,
  entityName: string,
): JournalWriting {
  const reasons = [...imbalances(piece), ...missingAccounts(piece, accounts, entityName)];
  if (reasons.length > 0) {
    return { reasons };
  }
  const customerSide: Side = piece.kind === "invoice" ? "debit" : "credit";
  const revenueSide: Side = customerSide === "debit" ? "credit" : "debit";
  const line = (account: string, side: Side, cents: number): JournalLine => ({
    journal: accounts.journalCode,
    issuedOn: piece.issuedOn,
    documentNumber: piece.number,
    account,
    label: piece.buyerName,
    debitCents: side === "debit" ? cents : null,
    creditCents: side === "credit" ? cents : null,
    channel: accounts.channel,
  });
  const byRate = (list: readonly RateAccount[], pick: (share: JournalVatShare) => number) =>
    piece.vatShares
      .filter((share) => pick(share) !== 0)
      .map((share) => line(accountOf(list, share), revenueSide, pick(share)));
  return {
    lines: [
      line(accounts.customerAccount, customerSide, piece.totalTtcCents),
      ...byRate(accounts.salesAccounts, (share) => share.taxableBaseCents),
      ...byRate(accounts.vatAccounts, (share) => share.vatCents),
    ],
  };
}

function accountOf(list: readonly RateAccount[], share: JournalVatShare): string {
  // Vérifié par `missingAccounts` avant toute écriture.
  return accountForRate(list, share.ratePercent) ?? "";
}

function missingAccounts(
  piece: JournalPiece,
  accounts: JournalAccounts,
  entityName: string,
): readonly string[] {
  return piece.vatShares.flatMap(({ ratePercent }) => {
    const rate = frenchRate(ratePercent);
    return [
      ...(accountForRate(accounts.salesAccounts, ratePercent) === null
        ? [`Réglez le compte de vente à ${rate} % dans les réglages du journal de ${entityName}.`]
        : []),
      ...(accountForRate(accounts.vatAccounts, ratePercent) === null
        ? [`Réglez le compte de TVA à ${rate} % dans les réglages du journal de ${entityName}.`]
        : []),
    ];
  });
}

/** Σ HT = HT, Σ TVA = TVA, HT + TVA = TTC, au centime, en entiers positifs. */
function imbalances(piece: JournalPiece): readonly string[] {
  const amounts = [
    piece.totalHtCents,
    piece.totalVatCents,
    piece.totalTtcCents,
    ...piece.vatShares.flatMap((share) => [share.taxableBaseCents, share.vatCents]),
  ];
  if (amounts.some((cents) => !Number.isSafeInteger(cents) || cents < 0)) {
    return [unbalanced(piece, "un montant n'est pas un nombre entier positif de centimes")];
  }
  const sum = (pick: (share: JournalVatShare) => number): number =>
    piece.vatShares.reduce((total, share) => total + pick(share), 0);
  const ht = sum((share) => share.taxableBaseCents);
  const vat = sum((share) => share.vatCents);
  return [
    ...(ht === piece.totalHtCents
      ? []
      : [unbalanced(piece, `HT par taux ${c(ht)} ≠ HT ${c(piece.totalHtCents)}`)]),
    ...(vat === piece.totalVatCents
      ? []
      : [unbalanced(piece, `TVA par taux ${c(vat)} ≠ TVA ${c(piece.totalVatCents)}`)]),
    ...(piece.totalHtCents + piece.totalVatCents === piece.totalTtcCents
      ? []
      : [
          unbalanced(
            piece,
            `HT ${c(piece.totalHtCents)} + TVA ${c(piece.totalVatCents)} ≠ TTC ${c(piece.totalTtcCents)}`,
          ),
        ]),
  ];
}

function unbalanced(piece: JournalPiece, detail: string): string {
  return `La pièce ${piece.number} ne s'équilibre pas (${detail}) : signalez-la à l'équipe technique, elle reste hors du journal.`;
}

function c(cents: number): string {
  return `${String(cents)} centimes`;
}
