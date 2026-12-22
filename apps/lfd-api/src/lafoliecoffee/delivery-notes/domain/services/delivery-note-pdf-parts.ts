import type { Buffer } from "node:buffer";

import type { CarrierNote, ClientNote } from "@lfd/backoffice-contracts";
import type { SheetFulfillment } from "@lfd/contracts";

import {
  type Doc,
  drawPageFolios,
  LEFT,
  longDate,
  MM,
  put,
  putCaps,
  rule,
  WIDTH,
} from "../../../../platform/pdf/paper-pdf-kit.js";
import { putNameBlock } from "../../../../platform/pdf/paper-name-block.js";
import { fulfillmentLines, methodLabel } from "../../../orders/domain/services/order-sheet-pdf.js";
import { articlesHeading as linesHeading } from "../../../orders/domain/services/order-sheet-pdf-format.js";
import {
  externalOrderNumberLine,
  paperHeader,
} from "../../../orders/domain/services/order-sheet-pdf-header.js";

/**
 * **Les morceaux communs aux deux BL imprimés** — transport et client (plan
 * E5a, § 2) : l'en-tête du bon de commande avec ses mots, les deux blocs de
 * tête, la note, le pied. Ce qui diffère — le tableau, le pavé de totaux, la
 * zone de réception — vit dans le rendu de chaque lecteur.
 */

/** Ce que les deux rendus reçoivent à côté du BL — jamais dedans. */
export interface DeliveryNoteArt {
  /** Le logo de l'en-tête, en octets PNG. */
  readonly logo: Buffer;
}

/** Un BL imprimable : celui du transport, ou celui du client. */
export type PrintableNote = CarrierNote | ClientNote;

/**
 * « BON DE LIVRAISON », son numéro, le rappel de la commande, et la référence
 * de commande du client sous le numéro quand il en a donné une.
 */
export function noteHeader(doc: Doc, note: PrintableNote, logo: Buffer): number {
  const dateLine = `Commande ${note.orderReference} du ${longDate(note.orderPlacedAt)}`;
  const subLine =
    note.receivedOn !== null
      ? `Remis le ${longDate(note.receivedOn)}`
      : note.requestedFor === null
        ? null
        : `Prévu le ${longDate(note.requestedFor)}`;
  return paperHeader(
    doc,
    {
      title: "BON DE LIVRAISON",
      reference: note.number,
      dateLine,
      subLine,
      externalLine: externalOrderNumberLine(note.externalOrderNumber ?? null),
    },
    logo,
    null,
  );
}

const SIGNATURE = "Signature exigée à la remise";
const HOLDER = "détenteur du compte";

/** Le nom à imprimer, et la seconde ligne s'il y en a une. */
function customerLines(note: PrintableNote): readonly [string, string | null] {
  if (note.audience === "client" && note.variant === "public") {
    const phone = note.customerPhone === null ? null : `Tél. ${note.customerPhone}`;
    return [note.customer.legalName, phone];
  }
  const legal =
    note.customer.legalName === note.customer.tradeName ? null : note.customer.legalName;
  return [note.customer.tradeName, legal];
}

/** L'acheminement imprimé : pour le livreur, avec le contact résolu. */
function deliveredAs(note: PrintableNote): SheetFulfillment {
  const delivery = note.audience === "carrier" ? note.delivery : undefined;
  if (delivery === undefined || delivery.contact === null) {
    return note.fulfillment;
  }
  const { contact } = delivery;
  const phone = contact.source === "holder" ? `${contact.phone} · ${HOLDER}` : contact.phone;
  return { ...note.fulfillment, contact: { ...contact, phone } };
}

/**
 * Ce qui se lit en gras sous l'adresse d'une livraison. La signature vaut pour
 * les deux lecteurs ; l'absence d'heure ou de contact et le contenant ne
 * regardent que le livreur, pour qui un blanc se lirait comme un oubli.
 */
function deliveryMentions(note: PrintableNote): readonly string[] {
  if (note.fulfillment.method !== "delivery") {
    return [];
  }
  const signature = note.fulfillment.signatureRequired ? [SIGNATURE] : [];
  const delivery = note.audience === "carrier" ? note.delivery : undefined;
  if (delivery === undefined) {
    return signature;
  }
  return [
    ...(note.fulfillment.window === null ? ["Sans heure convenue"] : []),
    ...(delivery.contact === null ? ["Aucun contact sur place"] : []),
    ...signature,
    ...(delivery.cratePickup === null ? [] : [`Contenant à récupérer : ${delivery.cratePickup}`]),
  ];
}

/** Les deux blocs de tête : à qui, et par quelle voie. */
export function noteParties(doc: Doc, note: PrintableNote, top: number): number {
  const half = LEFT + WIDTH / 2;
  const y = top + 5 * MM;
  putCaps(doc, "CLIENT", LEFT, y);
  putCaps(doc, "ACHEMINEMENT", half, y);
  const body = y + 5 * MM;
  const [name, second] = customerLines(note);
  const added = putNameBlock(doc, { name, second, x: LEFT, y: body, width: WIDTH / 2 - 6 * MM });
  put(doc, methodLabel(note.fulfillment), half, body, { size: 12, bold: true });
  let right = body + 5.5 * MM;
  for (const line of fulfillmentLines(deliveredAs(note))) {
    put(doc, line, half, right, { size: 11, width: WIDTH / 2 });
    // Une ligne trop longue passe dessous au lieu de sortir de la page.
    const wrapped = doc.heightOfString(line, { width: WIDTH / 2 }) - doc.currentLineHeight(true);
    right += 4.4 * MM + Math.max(0, wrapped);
  }
  for (const line of deliveryMentions(note)) {
    const width = WIDTH / 2;
    put(doc, line, half, right, { size: 11, bold: true, width });
    right += doc.heightOfString(line, { width }) + 0.4 * MM;
  }
  const bottom = Math.max(right, body + 11 * MM + added) + 2 * MM;
  rule(doc, bottom, 1);
  return bottom + 1;
}

/**
 * « ARTICLES — 3 lignes, 172 pièces » — la phrase du bon de commande : une
 * ligne au poids se compte à part (« 1 au poids »), jamais par ses grammes
 * (`vente-au-poids.md`, P5). Un BL à la pièce s'annonce comme avant. Ne
 * compte que les lignes imprimées : une ligne à zéro n'en est pas une
 * (2026-11-03).
 */
export function articlesHeading(note: PrintableNote): string {
  return linesHeading(note.lines.filter((line) => line.quantity > 0));
}

/** Un texte libre sous son titre, rien s'il est vide. */
function remark(doc: Doc, title: string, text: string, top: number): number {
  if (text === "") {
    return top;
  }
  const y = top + 3 * MM;
  putCaps(doc, title, LEFT, y);
  put(doc, text, LEFT, y + 4.8 * MM, { size: 11, width: WIDTH });
  return doc.y + 2 * MM;
}

/**
 * La note de la commande, puis les consignes de l'adresse figées à la
 * passation — chacune seulement si elle existe, sous le titre que porte aussi
 * le bon de commande.
 */
export function noteRemark(
  doc: Doc,
  note: PrintableNote,
  top: number,
  procedure: readonly PrintedProcedureStep[] = [],
): number {
  const afterNote = remark(doc, "NOTE", note.note, top);
  const afterAddress = remark(doc, "CONSIGNES DE L'ADRESSE", note.addressNote ?? "", afterNote);
  return remark(doc, "PROCÉDURE DE LIVRAISON", procedureText(procedure), afterAddress);
}

/** Une étape de la procédure de livraison figée sur la commande. */
export interface PrintedProcedureStep {
  readonly title: string;
  readonly body: string;
}

/**
 * « 1. Titre — texte », une étape par ligne, dans l'ordre ; un titre ou un
 * texte vide n'ajoute pas de tiret. `""` sans étape : rien ne s'imprime.
 */
export function procedureText(procedure: readonly PrintedProcedureStep[]): string {
  return procedure
    .map((step, index) => {
      const words = [step.title.trim(), step.body.trim()].filter((part) => part !== "");
      return `${String(index + 1)}. ${words.join(" — ")}`;
    })
    .join("\n");
}

/** La phrase qui empêche un comptable de classer le BL comme une facture. */
export const NOT_AN_INVOICE = "Ce n'est pas une facture.";

/** Le pied : les mentions propres au lecteur, puis « Ce n'est pas une facture. » et la date. */
export function noteFooter(
  doc: Doc,
  note: PrintableNote,
  top: number,
  mentions: readonly string[],
): void {
  let y = top + 4 * MM;
  rule(doc, y, 1);
  y += 3 * MM;
  for (const mention of mentions) {
    put(doc, mention, LEFT, y, { size: 9 });
    y += 4 * MM;
  }
  put(doc, NOT_AN_INVOICE, LEFT, y, { size: 9, bold: true });
  y += 4 * MM;
  put(doc, `Établi le ${longDate(note.issuedAt)}`, LEFT, y, { size: 9 });
}

/**
 * « Page n / N » au pied de chaque page, et le numéro du BL à gauche — posé
 * une fois le total connu (`bufferPages`, comme le récapitulatif de
 * commandes). Hugo, 2026-11-03.
 */
export function noteFolios(doc: Doc, note: PrintableNote): void {
  drawPageFolios(doc, `Bon de livraison ${note.number}`);
}
