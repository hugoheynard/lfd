import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";
import { SEPA_CREDIT_TRANSFER } from "../../../invoice/domain/entities/invoice.types.js";
import { frenchBankAccountOf } from "./french-bank-account.js";
import {
  CONTENT_WIDTH,
  InvoiceSheet,
  LEFT,
  MM,
  MUTED,
  type TextStyle,
} from "./invoice-pdf-sheet.js";
import { printedIban } from "./invoice-pdf-wording.js";

/**
 * **La page annexe « Coordonnées bancaires »** : le RIB de l'entité, en
 * dernière page de TOUTE facture, quel que soit son mode de règlement (demandé
 * par Hugo le 2026-12-30). Une facture au virement le dit donc deux fois : son
 * bloc de règlement ne bouge pas.
 *
 * Lu sur le vendeur FIGÉ de la pièce, jamais sur l'entité du jour. Un avoir n'en
 * a pas : personne ne paie un avoir. Une entité sans IBAN figé n'a rien à
 * montrer, et la pièce sort sans la page plutôt qu'avec un RIB vide.
 */
export const BANK_DETAILS_TITLE = "Annexe — Coordonnées bancaires";

/** Dit sur une facture qui ne se règle pas au virement : la page n'y change rien. */
export const BANK_DETAILS_INFORMATION =
  "Page donnée pour information : elle ne change pas le mode de règlement de cette facture.";

const TITLE: TextStyle = { size: 14, bold: true, width: CONTENT_WIDTH };
const NOTE: TextStyle = { size: 9, color: MUTED, width: CONTENT_WIDTH };
const LABEL_WIDTH = 45 * MM;
const LABEL: TextStyle = { size: 10, color: MUTED, width: LABEL_WIDTH };
const VALUE: TextStyle = { size: 11, bold: true, width: CONTENT_WIDTH - LABEL_WIDTH };
const GAP = 4 * MM;

/** Dessine la page si la pièce en a une ; ne touche à rien sinon. */
export function drawBankDetails(sheet: InvoiceSheet, state: InvoiceHead): void {
  if (state.correctedInvoiceId !== null || state.seller.creditorIban.trim() === "") {
    return;
  }
  sheet.doc.addPage();
  // Une page, quelques lignes : rien n'y déborde, donc rien à rappeler.
  const page = new InvoiceSheet(sheet.doc, () => undefined);
  page.advance(page.put(BANK_DETAILS_TITLE, LEFT, page.y, TITLE) + 1 * MM);
  page.advance(page.put(`Facture ${state.number}`, LEFT, page.y, NOTE) + GAP);
  page.rule(page.y);
  page.advance(GAP);
  for (const [label, value] of bankDetailRows(state)) {
    drawRow(page, label, value);
  }
  page.rule(page.y);
  page.advance(GAP);
  page.put(noteOf(state), LEFT, page.y, NOTE);
}

/** Le titulaire, l'IBAN, le BIC, puis le découpage du RIB quand le compte est français. */
function bankDetailRows({ seller }: InvoiceHead): readonly (readonly [string, string])[] {
  const account = frenchBankAccountOf(seller.creditorIban);
  return [
    ["Titulaire", seller.name],
    ["Adresse", seller.addressLines.join("\n")],
    ["IBAN", printedIban(seller.creditorIban)],
    ...(seller.creditorBic === null ? [] : [["BIC", seller.creditorBic] as const]),
    ...(account === null
      ? []
      : ([
          ["Code banque", account.bankCode],
          ["Code guichet", account.branchCode],
          ["Numéro de compte", account.accountNumber],
          ["Clé RIB", account.key],
        ] as const)),
  ];
}

function drawRow(page: InvoiceSheet, label: string, value: string): void {
  const height = Math.max(page.heightOf(label, LABEL), page.heightOf(value, VALUE));
  page.put(label, LEFT, page.y, LABEL);
  page.put(value, LEFT + LABEL_WIDTH, page.y, VALUE);
  page.advance(height + 2 * MM);
}

/** Au virement, la référence à reporter ; sinon, que rien n'est à virer pour autant. */
function noteOf(state: InvoiceHead): string {
  return state.paymentMeans?.code === SEPA_CREDIT_TRANSFER
    ? `Référence à reporter sur le virement : ${state.number}.`
    : BANK_DETAILS_INFORMATION;
}
