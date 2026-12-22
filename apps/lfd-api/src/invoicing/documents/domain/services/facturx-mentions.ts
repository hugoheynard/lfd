import {
  CREDIT_NOTE,
  type InvoiceMentions,
  type InvoiceOrderReference,
  type InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";
import {
  publicDeadlineDaysOf,
  publicPaymentConditionText,
  type DueInvoiceFacts,
} from "./public-invoice-due.js";
import { basisPointsPercent, centsAmount, textElement } from "./facturx-format.js";

/**
 * Les mentions en clair du XML Factur-X : conditions de paiement (BT-20) et
 * notes (BG-1), avec le code de sujet UNTDID 4451 que l'usage français de
 * Factur-X leur donne.
 *
 * Codes de sujet : `PMD` pénalités, `PMT` indemnité forfaitaire, `AAB`
 * escompte — les trois que la règle BR-FR-05 du Schematron BR-FR Flux 2
 * v1.4.0.04 exige dans BG-1 et retrouve dans nos pièces ; `AAI` information
 * générale, admis par la liste de codes du Schematron Factur-X 1.09.2
 * (`__tests__/facturx-fr-conformance.spec.ts`, vérifié le 2026-10-22).
 */

const SUBJECT_LATE_PENALTIES = "PMD";
const SUBJECT_RECOVERY_INDEMNITY = "PMT";
const SUBJECT_EARLY_PAYMENT = "AAB";
const SUBJECT_GENERAL = "AAI";

const OPERATION_LABELS: Readonly<Record<InvoiceMentions["operationCategory"], string>> = {
  goods: "livraison de biens",
};

/** BT-20 — l'échéance et les trois mentions de retard, en une phrase par sujet. */
export function paymentTermsDescription(state: InvoiceHead): string {
  return [
    ...(state.prepayment === null ? [] : [settledText(state)]),
    dueText(state),
    latePenaltiesText(state),
    recoveryIndemnityText(state),
    state.mentions.earlyPaymentDiscount,
  ].join(" ");
}

/**
 * Une facture rien à payer (plan des commandes à zéro, § 2.4) : la même
 * phrase sur le XML (BT-20) et le PDF.
 */
export const NOTHING_DUE_TEXT = "Net à payer : 0,00 € — rien à régler.";

/**
 * Le règlement d'une facture à payer par carte (code 48 sans déjà payé), sur
 * le PDF. 🔴 Le lien n'est pas imprimé : il est révocable, alors qu'un PDF ne
 * se réémet pas — la phrase dit où le trouver.
 */
export const CARD_LINK_TEXT =
  "Carte bancaire, par le lien reçu par e-mail ou depuis votre espace client.";

/**
 * L'échéance dite en clair. Une facture rien à payer le dit, sans échéance ;
 * une facture publique dit la condition de Chorus (le délai part du dépôt,
 * T1″) — choisie par la nature de l'acheteur figé. `dueOn === null` hors de
 * ces deux cas désigne l'avoir.
 */
export function dueText(state: InvoiceHead): string {
  if (state.nothingDue) {
    return NOTHING_DUE_TEXT;
  }
  const publicDays = publicDeadlineDaysOf(dueFactsOf(state));
  if (publicDays !== null) {
    return publicPaymentConditionText(publicDays);
  }
  return state.dueOn === null ? "Avoir : sans échéance." : `Échéance : ${frenchDate(state.dueOn)}.`;
}

/** Les faits d'échéance d'une pièce figée. */
export function dueFactsOf(state: InvoiceHead): DueInvoiceFacts {
  return {
    isCreditNote: state.type === CREDIT_NOTE,
    buyerLegalForm: state.buyer.legalForm,
    issuedOn: state.issuedOn,
    dueOn: state.dueOn,
  };
}

/** « Motif de l'avoir : … » — la même phrase sur le XML (BG-1, `AAI`) et le PDF. */
export function creditReasonText(reason: string): string {
  return `Motif de l'avoir : ${reason}`;
}

/** BG-1 — les mentions légales, la liste des bons couverts et le motif d'un avoir v3. */
export function documentNotes(state: InvoiceHead & { readonly creditReason?: string }): string {
  return [
    note(latePenaltiesText(state), SUBJECT_LATE_PENALTIES),
    note(recoveryIndemnityText(state), SUBJECT_RECOVERY_INDEMNITY),
    note(state.mentions.earlyPaymentDiscount, SUBJECT_EARLY_PAYMENT),
    note(operationText(state), SUBJECT_GENERAL),
    note(ordersText(state.orders), SUBJECT_GENERAL),
    ...freeDeliveryTexts(state.orders).map((text) => note(text, SUBJECT_GENERAL)),
    ...(state.creditReason === undefined
      ? []
      : [note(creditReasonText(state.creditReason), SUBJECT_GENERAL)]),
  ].join("");
}

/**
 * « Facture acquittée le 12/10/2026 par carte. » — la facture carte (E5a) ;
 * la même phrase sur le XML et le PDF.
 */
export function settledText(state: InvoiceHead): string {
  return state.prepayment === null
    ? ""
    : `Facture acquittée le ${frenchDate(state.prepayment.paidOn)} par carte.`;
}

/** « Pénalités de retard : 10,15 % l'an. » — la même phrase sur le XML et le PDF. */
export function latePenaltiesText(state: InvoiceHead): string {
  const rate = basisPointsPercent(state.mentions.latePenaltyRateBasisPoints).replace(".", ",");
  return `Pénalités de retard : ${rate} % l'an.`;
}

/** « Indemnité forfaitaire pour frais de recouvrement : 40,00 €. » */
export function recoveryIndemnityText(state: InvoiceHead): string {
  const amount = centsAmount(state.mentions.recoveryIndemnityCents).replace(".", ",");
  return `Indemnité forfaitaire pour frais de recouvrement : ${amount} €.`;
}

/**
 * La catégorie d'opération. L'option débits n'est jamais prise
 * (`vatOnDebits: false`) : rien ne l'annonce, faute de mention à porter.
 */
export function operationText(state: InvoiceHead): string {
  return `Catégorie d'opération : ${OPERATION_LABELS[state.mentions.operationCategory]}.`;
}

/**
 * **La ligne de référence** : les commandes couvertes, la référence que le
 * client leur a donnée quand il en a donné une, leur réception réelle (livrée
 * ou retirée, « reçue le ») — une mention obligatoire —, puis les bons de
 * livraison facturés. La norme n'admet qu'UNE référence de commande (BT-13,
 * 0..1) et une facture du mois en couvre plusieurs : la liste entière vit
 * donc en note, et BT-13 suit `buyerOrderReferenceOf`.
 *
 * « ORD-1042 (votre référence PO-778, reçue le …) » pour un bon qui porte une
 * référence ; sans elle, la phrase est celle d'un bon d'avant la référence,
 * au caractère près.
 *
 * « Commandes : ORD-1042 (reçue le …) — Bons de livraison : BL-1042-1 »
 * depuis E6c2 (Hugo, 2026-10-25, plan E6 § 11) : après un départ incomplet,
 * le BL dit ce qui est facturé, la commande ce qui a été demandé. Une facture
 * émise avant ne portait pas ses BL (`deliveryNoteNumbers` absent) : la
 * seconde moitié se tait. Seul le rendu change : une facture déjà émise garde
 * son PDF et son Factur-X archivés (`document_sha256`, `invoice_immutable`)
 * — rien n'est réécrit.
 */
export function ordersText(orders: readonly InvoiceOrderReference[]): string {
  const listed = orders.map((order) => {
    const received =
      order.receivedOn === null
        ? "réception non constatée"
        : `reçue le ${frenchDate(order.receivedOn)}`;
    const external = order.externalOrderNumber;
    return external === undefined
      ? `${order.reference} (${received})`
      : `${order.reference} (votre référence ${external}, ${received})`;
  });
  const notes = orders.flatMap((order) => order.deliveryNoteNumbers ?? []);
  const delivered = notes.length === 0 ? "" : ` — Bons de livraison : ${notes.join(", ")}`;
  return `Commandes : ${listed.join(", ")}${delivered}.`;
}

/** Le libellé de la mention quand la livraison est offerte par le franco de la route. */
export const INVOICE_FREE_DELIVERY_LABEL = "Livraison offerte";

/**
 * **La livraison offerte, une phrase par bon concerné** (plan
 * `frais-et-livraison-offerte.md`) : « Livraison offerte — 24,00 € HT
 * (ORD-1042). », ou le libellé français de la promotion qui l'a offerte. Le
 * montant est le barème HT que la livraison aurait coûté ; il n'entre dans
 * aucun total. La même phrase part en note BG-1 (`AAI`) et sous la ligne de
 * référence du PDF. Une pièce sans livraison offerte figée n'en dit rien.
 */
export function freeDeliveryTexts(orders: readonly InvoiceOrderReference[]): readonly string[] {
  return orders.flatMap((order) => {
    const free = order.freeDelivery;
    if (free === undefined || free.waivedCents === 0) {
      return [];
    }
    const label = free.label?.fr ?? INVOICE_FREE_DELIVERY_LABEL;
    const amount = centsAmount(free.waivedCents).replace(".", ",");
    return [`${label} — ${amount} € HT (${order.reference}).`];
  });
}

function note(content: string, subject: string): string {
  return `<ram:IncludedNote>${textElement("ram:Content", content)}${textElement("ram:SubjectCode", subject)}</ram:IncludedNote>`;
}

/** `AAAA-MM-JJ` → `JJ/MM/AAAA`. */
export function frenchDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day ?? ""}/${month ?? ""}/${year ?? ""}`;
}
