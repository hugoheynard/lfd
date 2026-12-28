import type { EventPurchaseOrderChange } from "@lfd/backoffice-contracts";

import { weekdayLongDate } from "../../../../platform/pdf/paper-pdf-kit.js";
import type {
  PurchaseOrderHandover,
  PurchaseOrderLine,
} from "../value-objects/purchase-order-content.js";
import type { PurchaseOrderRecipient } from "../value-objects/purchase-order-recipient.js";
import type { PreparedContent, PurchaseOrderDraft } from "./purchase-order-draft.js";
import { lineQuantityText } from "./purchase-order-wording.js";

/**
 * **Ce qui change d'un bon à un autre**, en mots d'équipe. Vide : les deux
 * demandent la même chose, et une version de plus n'aurait rien à dire. L'ordre des
 * lignes n'y compte pas : il ne change rien à préparer.
 */
export function purchaseOrderChanges(
  before: PurchaseOrderDraft,
  after: PurchaseOrderDraft,
): readonly EventPurchaseOrderChange[] {
  return [
    ...headChanges(before.content, after.content),
    ...recipientChanges(before.recipient, after),
    ...lineChanges(before.content.lines, after.content.lines),
  ];
}

function headChanges(
  before: PreparedContent,
  after: PreparedContent,
): readonly EventPurchaseOrderChange[] {
  return [
    ...changed("Événement", before.eventName, after.eventName),
    ...changed("Commande", before.orderName, after.orderName),
    ...changed("Commandé par", before.organizerName, after.organizerName),
    ...changed("Fournisseur", before.supplierName, after.supplierName),
    ...changed("Jour", weekdayLongDate(before.day), weekdayLongDate(after.day)),
    ...changed("Heure de remise", before.time, after.time),
    ...changed("Lieu", placeText(before.handover), placeText(after.handover)),
  ];
}

function placeText(handover: PurchaseOrderHandover): string {
  return handover.method === "pickup" ? `Retrait : ${handover.pickupName}` : "Livraison";
}

/**
 * Dit qu'elle a changé, jamais ce qu'elle était : un écart se lit à l'écran et
 * survivrait à l'effacement. Une personne ou une adresse effacée n'est pas un écart ;
 * une autre donnée depuis en est un, le livreur irait au mauvais endroit.
 */
function recipientChanges(
  before: PurchaseOrderRecipient,
  { recipient: after, addressSavedAt }: PurchaseOrderDraft,
): readonly EventPurchaseOrderChange[] {
  if (after.kind !== "known" || before.kind === "none") {
    return [];
  }
  if (before.kind === "erased") {
    // L'ancienne ne se compare plus : seule une adresse qu'on sait gardée telle quelle se tait.
    const isAddressKept = addressSavedAt !== undefined && addressSavedAt <= before.at;
    return [
      ...(after.name === null ? [] : [said("Destinataire modifié")]),
      ...(isAddressKept ? [] : [said("Adresse modifiée")]),
    ];
  }
  const addressParts = (recipient: typeof after) => {
    const { label, ligne1, ligne2, codePostal, ville, pays } = recipient.address;
    return JSON.stringify([label, ligne1, ligne2, codePostal, ville, pays]);
  };
  return [
    ...(before.name === after.name && before.phone === after.phone
      ? []
      : [said("Destinataire modifié")]),
    ...(addressParts(before) === addressParts(after) ? [] : [said("Adresse modifiée")]),
  ];
}

function lineChanges(
  before: readonly PurchaseOrderLine[],
  after: readonly PurchaseOrderLine[],
): readonly EventPurchaseOrderChange[] {
  const previous = new Map(before.map((line) => [line.lineId, line]));
  const kept = new Set(after.map(({ lineId }) => lineId));
  return [
    ...after.flatMap((line) => {
      const old = previous.get(line.lineId);
      return old === undefined ? [added(line)] : sameLineChanges(old, line);
    }),
    ...before.filter(({ lineId }) => !kept.has(lineId)).map(removed),
  ];
}

function sameLineChanges(
  before: PurchaseOrderLine,
  after: PurchaseOrderLine,
): readonly EventPurchaseOrderChange[] {
  const { label } = after;
  return [
    ...changed("Libellé", before.label, label),
    ...changed(label, lineQuantityText(before), lineQuantityText(after)),
    ...changed(`${label} — précision`, before.note, after.note),
    ...changed(`${label} — rubrique`, before.section, after.section),
    ...changed(`${label} — produit`, skuOf(before), skuOf(after)),
  ];
}

function skuOf({ item }: PurchaseOrderLine): string | null {
  return item.kind === "article" ? item.sku : null;
}

function added(line: PurchaseOrderLine): EventPurchaseOrderChange {
  return { kind: "added", label: line.label, from: null, to: lineQuantityText(line) };
}

function removed(line: PurchaseOrderLine): EventPurchaseOrderChange {
  return { kind: "removed", label: line.label, from: lineQuantityText(line), to: null };
}

function changed(
  label: string,
  from: string | null,
  to: string | null,
): readonly EventPurchaseOrderChange[] {
  return from === to ? [] : [{ kind: "changed", label, from, to }];
}

function said(label: string): EventPurchaseOrderChange {
  return { kind: "changed", label, from: null, to: null };
}
