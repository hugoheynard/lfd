import type { ClientSheet, ClientSheetLine, SheetFulfillment, SheetMoney } from "@lfd/contracts";

import { sheetShowsTtc } from "./order-sheet.js";
import { money } from "./order-sheet-pdf-format.js";
import { freeDeliveryRows } from "./order-sheet-pdf-free-delivery.js";
import { orderPretaxCents } from "@lfd/money";
import { eligibleBaseCentsOf, pickupDiscountLabel, pickupSiteOf } from "./pickup-discount-label.js";

/**
 * **Le pavé de totaux du bon de commande**, ligne par ligne — sans dessin.
 *
 * Sorti de `order-sheet-pdf.ts` le 2026-10-09 : le bon public y a ajouté son
 * propre pied, et l'ordre des lignes est une règle qu'on éprouve mieux à part
 * de la plume.
 */

/**
 * Ce que le pavé lit d'un papier chiffré : sa variante, ses montants, et les
 * totaux TTC de ses lignes. Le bon de commande en est un, le bon de livraison
 * client aussi (plan E5a, § 2) — le même pavé, jamais un second.
 */
export interface PricedPaper {
  readonly variant: ClientSheet["variant"];
  readonly money: SheetMoney;
  /** Le point de retrait figé, que nomme la remise. */
  readonly fulfillment: Pick<SheetFulfillment, "method" | "address" | "pickupLabel">;
  readonly lines: readonly Pick<ClientSheetLine, "unitPriceTtcCents" | "lineTotalTtcCents">[];
}

/** Une ligne du pavé de totaux. */
export interface TotalRow {
  readonly label: string;
  readonly value: string;
  readonly rule?: boolean;
  readonly strong?: boolean;
}

/**
 * La mention d'un bon au compte, sous son total HT : elle dit OÙ le client
 * trouvera ce que le bon ne chiffre plus (F5).
 */
export const PRETAX_ONLY_NOTE = "TVA et TTC sur la facture du mois.";

/** La même mention, d'une commande au compte qui a sa propre facture. */
export const OWN_INVOICE_PRETAX_NOTE = "TVA et TTC sur sa propre facture.";

/** Où le client lira la TVA et le TTC de son bon au compte. */
export function pretaxNoteOf(totals: Pick<SheetMoney, "separateInvoice">): string {
  return totals.separateInvoice === true ? OWN_INVOICE_PRETAX_NOTE : PRETAX_ONLY_NOTE;
}

/**
 * La mention d'une commande offerte par l'équipe, sous ses totaux nuls : rien
 * n'est dû, et aucune facture ne viendra (`la-commande-offerte.md`).
 */
export const OFFERED_NOTE = "Commande offerte — sans facturation.";

/**
 * La mention d'une commande interne d'un de nos restaurants : ni cadeau ni
 * vente, rien n'est dû et aucune facture ne viendra.
 */
export const IN_HOUSE_NOTE = "Commande interne — sans facturation.";

/**
 * La mention d'une commande que l'organisateur d'un événement facture avec son
 * propre outil. Elle ne dit rien du paiement.
 */
export const BILLED_OUTSIDE_NOTE = "Facturée hors de l'application.";

/**
 * La mention d'un papier dont rien ne se facture chez nous — offerte, interne,
 * ou facturée hors de l'application —, ou `null`. Le bon de commande et le bon
 * de livraison la lisent ici, pour dire la même chose. Sans `default` : un
 * régime de plus ne compile pas tant qu'il n'a pas répondu.
 */
export function unbilledNoteOf(settlement: SheetMoney["settlement"]): string | null {
  switch (settlement) {
    case "offered":
      return OFFERED_NOTE;
    case "in_house":
      return IN_HOUSE_NOTE;
    case "billed_outside":
      return BILLED_OUTSIDE_NOTE;
    case "paid":
    case "due":
    case "account":
    case "free":
    case "shop_till":
    case "shop_till_prepaid":
    case "third_party_app":
      return null;
  }
}

/**
 * **Ce papier porte-t-il des montants ?** Non pour une commande interne (décidé
 * par Hugo le 2026-11-26) ni pour une commande facturée hors de l'application :
 * son client lirait nos montants à côté de la facture de l'organisateur. Les
 * quantités seules, et la mention de {@link unbilledNoteOf}.
 */
export function isPricedPaper(settlement: SheetMoney["settlement"]): boolean {
  switch (settlement) {
    case "in_house":
    case "billed_outside":
      return false;
    case "paid":
    case "due":
    case "account":
    case "free":
    case "shop_till":
    case "shop_till_prepaid":
    case "third_party_app":
    case "offered":
      return true;
  }
}

/**
 * La mention qui explique l'astérisque d'une ligne exclue de la remise de
 * retrait — écrite une fois, au pied du bon (lot C).
 */
export const PICKUP_DISCOUNT_EXCLUDED_NOTE = "* Non concerné par la remise retrait.";

/**
 * Le libellé de la remise de retrait, précis sur le point et la règle figés
 * ({@link pickupDiscountLabel}) — ou le nom de la promotion figé sur la
 * commande (L8b), en français : le bon est un document archivé. L'assiette est dans la convention du bon :
 * HT pour le pro, TTC pour le public quand ses lignes en portent un.
 */
function discountLabel(sheet: PricedPaper, ttc: boolean): string {
  return pickupDiscountLabel({
    adjustment: sheet.money.discountAdjustment,
    site: pickupSiteOf(sheet.fulfillment),
    eligibleCents: eligibleBaseCentsOf(sheet.money, ttc),
    promotionLabel: sheet.money.discountLabel?.fr,
  });
}

/** Une remise du pavé : son libellé, son HT et son TTC figé (`null` hors `exact_ht`), signés. */
interface DiscountGesture {
  readonly label: string;
  readonly pretaxCents: number;
  readonly ttcCents: number;
}

/**
 * **Une ligne par remise de panier** quand le papier en porte plusieurs (plan
 * des promotions, § 18.6, lot M4) ; sinon LA ligne d'hier, son libellé
 * compris — une seule remise rend le papier d'aujourd'hui au caractère près.
 */
function discountGestures(sheet: PricedPaper, ttc: boolean): readonly DiscountGesture[] {
  const lines = sheet.money.discountLines;
  if (lines !== undefined && lines.length > 1) {
    return lines.map((line) => ({
      label: line.label,
      pretaxCents: -line.cents,
      ttcCents: -(line.ttcCents ?? 0),
    }));
  }
  return [
    {
      label: discountLabel(sheet, ttc),
      pretaxCents: -sheet.money.discountCents,
      ttcCents: -(sheet.money.ttcTerms?.discountCents ?? 0),
    },
  ];
}

/**
 * Les gestes entre les articles et le total — remise, bon, livraison,
 * surtaxe —, chacun seulement s'il a eu lieu. Communs aux deux bons.
 */
function adjustmentRows(sheet: PricedPaper): readonly TotalRow[] {
  const totals = sheet.money;
  return [
    ...(totals.discountCents === 0
      ? []
      : discountGestures(sheet, false).map((gesture) => ({
          label: gesture.label,
          value: money(gesture.pretaxCents),
        }))),
    // Le bon de fidélité, après la remise et sur sa propre ligne (plan des points, C7).
    ...(totals.voucherDiscountCents === 0
      ? []
      : [{ label: "Bon de fidélité", value: money(-totals.voucherDiscountCents) }]),
    ...(totals.deliveryFeeCents === 0
      ? []
      : [{ label: "Livraison", value: money(totals.deliveryFeeCents) }]),
    ...freeDeliveryRows(totals, false),
    // La surtaxe s'ajoute APRÈS la remise : on ne fait pas de geste commercial
    // sur une pénalité de retard.
    ...(totals.lateFeeCents === 0
      ? []
      : [{ label: "Surtaxe de commande tardive", value: money(totals.lateFeeCents) }]),
  ];
}

/**
 * La TVA par taux, figée sur la commande. `null` = commande antérieure au gel :
 * on dit le total, ce qui est vrai, plutôt qu'un détail reconstitué qui pourrait
 * ne pas être celui qu'on a facturé.
 */
function vatRows(totals: SheetMoney): readonly TotalRow[] {
  return totals.vatShares === null
    ? [{ label: "dont TVA", value: money(totals.vatCents) }]
    : totals.vatShares.map((share) => ({
        label: `dont TVA ${String(share.rate).replace(".", ",")} %`,
        value: money(share.amountCents),
      }));
}

/**
 * **Le pied d'un pro au compte : le HT, et rien d'autre** (plan
 * `bons-et-facture-concordants`, F5). La TVA se calcule une fois sur le mois :
 * un TTC par bon différerait de quelques centimes de la facture, et une
 * différence ressemble à une erreur. Aucun chiffre de TVA ni de TTC ici.
 */
function pretaxTail(pretaxCents: number): readonly TotalRow[] {
  return [{ label: "Total HT", value: money(pretaxCents), rule: true, strong: true }];
}

/** Le pied d'une commande pro réglée à la commande (carte, gratuite) : inchangé. */
function taxedTail(totals: SheetMoney, pretaxCents: number): readonly TotalRow[] {
  return [
    { label: "Total avant TVA", value: money(pretaxCents), rule: true },
    ...vatRows(totals),
    { label: "Total TTC", value: money(totals.totalCents), rule: true, strong: true },
  ];
}

/** Le pied du bon pro, dans l'ordre où la référence le pose. */
function proRows(sheet: PricedPaper): readonly TotalRow[] {
  const totals = sheet.money;
  const pretax = orderPretaxCents(totals);
  return [
    // 🔴 **« HT » est écrit, il n'est plus sous-entendu.** La colonne des
    // articles peut être en TTC ; un pied qui dirait « Sous-total » au-dessous
    // inviterait à une addition qui ne tombe pas — et l'écart n'est pas un
    // arrondi, c'est la TVA entière (R3, 2026-09-21).
    { label: "Sous-total HT", value: money(totals.subtotalCents) },
    ...adjustmentRows(sheet),
    ...(totals.settlement === "account" ? pretaxTail(pretax) : taxedTail(totals, pretax)),
  ];
}

/**
 * Le montant des articles tel que la colonne le montre : la somme des totaux
 * de ligne TTC scellés, ou le sous-total HT figé quand la feuille n'en porte
 * pas (commande antérieure à R3 — le tableau est alors en HT aussi).
 */
function articlesCents(sheet: PricedPaper): number {
  if (!sheetShowsTtc(sheet)) {
    return sheet.money.subtotalCents;
  }
  return sheet.lines.reduce((sum, line) => sum + (line.lineTotalTtcCents ?? 0), 0);
}

/** Un geste du pied public : son libellé, et son montant HT figé, signé. */
interface Gesture {
  readonly label: string;
  readonly pretaxCents: number;
}

/** Les gestes qui ont eu lieu, signés comme ils pèsent sur le total. */
function gesturesOf(sheet: PricedPaper, ttc: boolean): readonly Gesture[] {
  const totals = sheet.money;
  return [
    ...discountGestures(sheet, ttc),
    { label: "Bon de fidélité", pretaxCents: -totals.voucherDiscountCents },
    { label: "Livraison", pretaxCents: totals.deliveryFeeCents },
    { label: "Surtaxe de commande tardive", pretaxCents: totals.lateFeeCents },
  ].filter((gesture) => gesture.pretaxCents !== 0);
}

/**
 * Les mêmes, en HT, publiés en centimes pour le reçu d'une vente dont la commande
 * n'a pas figé ses montants TTC : il les additionne et contrôle leur somme.
 */
export function pretaxGesturesOf(
  sheet: PricedPaper,
): readonly { readonly label: string; readonly cents: number }[] {
  return gesturesOf(sheet, false).map(({ label, pretaxCents }) => ({ label, cents: pretaxCents }));
}

/**
 * Les gestes **en TTC** (Hugo, 2026-10-09 : « en TTC recalculé »).
 *
 * La commande fige ses gestes HORS taxe et ne fige pas leur part de TVA par
 * taux (`SheetMoney`, vérifié le 2026-10-09). Ce qu'elle fige, en revanche, ce
 * sont les deux bouts : le total TTC, et chaque ligne TTC. L'écart entre les
 * deux EST la somme TTC des gestes — c'est lui qu'on répartit, au prorata de
 * leur montant HT, le dernier prenant le reste au centime. La colonne retombe
 * donc exactement sur le Total TTC, sans qu'aucun taux ne soit deviné.
 *
 * Gestes qui s'annulent en HT (somme nulle) : aucune clé de répartition
 * honnête n'existe, ils restent en HT et le disent.
 */
function taxedGestureRows(sheet: PricedPaper): readonly TotalRow[] {
  const frozen = frozenTtcGestureRows(sheet);
  if (frozen !== null) {
    return frozen;
  }
  const gestures = gesturesOf(sheet, sheetShowsTtc(sheet));
  const pretaxSum = gestures.reduce((sum, gesture) => sum + gesture.pretaxCents, 0);
  if (gestures.length === 0) {
    return [];
  }
  if (pretaxSum === 0) {
    return gestures.map((gesture) => ({
      label: `${gesture.label} (HT)`,
      value: money(gesture.pretaxCents),
    }));
  }
  const residual = sheet.money.totalCents - articlesCents(sheet);
  let allotted = 0;
  return gestures.map((gesture, index) => {
    const last = index === gestures.length - 1;
    const taxed = last
      ? residual - allotted
      : Math.round((gesture.pretaxCents * residual) / pretaxSum);
    allotted += taxed;
    return { label: gesture.label, value: money(taxed) };
  });
}

/** Un geste en TTC, signé comme il pèse sur le total. */
export interface TtcGesture {
  readonly label: string;
  readonly cents: number;
}

/**
 * Les gestes d'une commande **composée en TTC** (`exact_ht`,
 * `documentation/pricing/centime-et-tva/le-ttc-fait-foi.md`) : leurs TTC
 * sont figés, on les écrit tels quels — aucune répartition, le format du
 * ticket. `null` pour une autre commande, qui garde la répartition.
 *
 * Publiés en centimes pour le reçu d'une vente à un particulier, qui les
 * additionne sur plusieurs bons et contrôle leur somme.
 */
export function frozenTtcGesturesOf(sheet: PricedPaper): readonly TtcGesture[] | null {
  const ttc = sheet.money.ttcTerms;
  if (ttc === undefined) {
    return null;
  }
  return [
    ...discountGestures(sheet, true).map((gesture) => ({
      label: gesture.label,
      cents: gesture.ttcCents,
    })),
    { label: "Bon de fidélité", cents: -ttc.voucherCents },
    { label: "Livraison", cents: ttc.deliveryFeeCents },
  ].filter((gesture) => gesture.cents !== 0);
}

/** Les mêmes, prêts à imprimer. */
function frozenTtcGestureRows(sheet: PricedPaper): readonly TotalRow[] | null {
  const gestures = frozenTtcGesturesOf(sheet);
  return gestures === null
    ? null
    : gestures.map((gesture) => ({ label: gesture.label, value: money(gesture.cents) }));
}

/**
 * **Le pied du bon public** (plan `architecture-bon-de-commande.md`, §2.2) : les articles,
 * les gestes en TTC s'il y en a, le **Total TTC**, puis « dont TVA ». Ni
 * « Sous-total HT » ni « Total avant TVA » : un particulier lit un prix taxe
 * comprise, et la colonne s'additionne.
 */
function publicRows(sheet: PricedPaper): readonly TotalRow[] {
  const totals = sheet.money;
  return [
    { label: "Articles", value: money(articlesCents(sheet)) },
    ...taxedGestureRows(sheet),
    // Hors de la répartition TTC : ces deux lignes s'annulent.
    ...freeDeliveryRows(totals, true),
    { label: "Total TTC", value: money(totals.totalCents), rule: true, strong: true },
    ...(totals.ttcByRate === undefined ? vatRows(totals) : rateRows(totals.ttcByRate)),
  ];
}

/**
 * Le récapitulatif par taux d'une commande composée en TTC — HT, TVA et TTC
 * de chaque taux, LUS sur la part figée (`ttc_by_rate`), jamais reconstitués.
 */
function rateRows(parts: NonNullable<SheetMoney["ttcByRate"]>): readonly TotalRow[] {
  return parts.map((part) => ({
    label: `dont TVA ${String(part.rate).replace(".", ",")} % (HT ${money(part.htCents)} · TTC ${money(part.ttcCents)})`,
    value: money(part.vatCents),
  }));
}

/** Les lignes du pavé de totaux, selon le bon. */
export function totalRows(sheet: PricedPaper): readonly TotalRow[] {
  return sheet.variant === "public" ? publicRows(sheet) : proRows(sheet);
}
