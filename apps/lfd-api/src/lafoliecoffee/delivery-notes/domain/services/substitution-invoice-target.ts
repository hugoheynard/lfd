import { lateFeeAdjustmentSchema } from "@lfd/contracts";

import { simulateInvoiceDossier } from "../../../accounting/domain/services/invoice-dossier.js";
import type {
  FrozenDeliveryVatMode,
  FrozenInvoiceDiscount,
  FrozenInvoiceDiscountPart,
  FrozenInvoiceLine,
  FrozenInvoiceOrder,
} from "../../../accounting/domain/services/invoice-dossier.types.js";
import type { FrozenBasketDiscount } from "../../../orders/domain/services/frozen-basket-discounts.js";
import type { DeliveryNoteState } from "../entities/delivery-note.js";
import {
  SubstitutionNoteTermsMissingError,
  SubstitutionRefusedError,
} from "../errors/substitution-errors.js";
import { deliveryNoteDiscountPartsOf } from "./delivery-note-discount-parts.js";

/** Un état du bon d'origine, tel que sa facture le lira. */
export type InvoicedNote = Pick<DeliveryNoteState, "lines" | "terms">;

/** Le bon d'origine avant et après la correction, et ce qui le découpe. */
export interface SubstitutionTargetInput {
  readonly reference: string;
  /** L'instant du bon : la facture s'en sert pour nommer, jamais pour compter. */
  readonly createdAt: Date;
  readonly before: InvoicedNote;
  readonly after: InvoicedNote;
  /** Les remises de panier figées de la commande, dans l'ordre d'application. */
  readonly discounts: readonly FrozenBasketDiscount[];
  /** Le taux de l'article remplacé, en pourcent. */
  readonly vatRate: number;
}

/** Ce qui nomme et découpe un bon pour la facture : la référence, l'instant, les remises. */
export type InvoicedNoteContext = Pick<
  SubstitutionTargetInput,
  "reference" | "createdAt" | "discounts"
>;

/**
 * Plusieurs remises sans parts figées : la cible du remplacement refuse, une
 * base TOTALE les lit comme la facture les lit en base — sans parts, découpées
 * par la facture elle-même, ce qui ne change pas leur somme.
 */
type UnsplitDiscounts = "refuse" | "as_invoiced";

/** Au moins deux remises : la facture reprend alors leurs parts figées, une par une. */
const CHAINED_DISCOUNTS = 2;

/**
 * **La base HT que le remplaçant doit retrouver « au prix d'origine »** —
 * par le code même de la facture du mois : le bon d'origine, avant puis après
 * la correction, passé par `simulateInvoiceDossier`, et la différence de sa
 * base imposable, taux par taux. La facture additionne les bons et calcule la
 * TVA une fois par taux sur cette base : si le complément rend exactement ce
 * que le taux du remplacé perd, et que les autres taux ne bougent pas, la
 * TVA et le TTC de la facture restent les mêmes, au centime.
 *
 * Pur. Rend la cible en centimes HT, strictement positive.
 *
 * @throws {SubstitutionRefusedError} la base d'un autre taux bouge
 *   (`other_rate_moves`), la cible est nulle ou négative (`no_target`), ou
 *   plusieurs remises ne sont pas réparties par taux (`discounts_unsplit`).
 * @throws {SubstitutionNoteTermsMissingError} un bon sans en-tête.
 */
export function substitutionTargetOf(input: SubstitutionTargetInput): number {
  const before = taxableBasesOf(frozenOf(input, input.before));
  const after = taxableBasesOf(frozenOf(input, input.after));
  const rates = new Set([...before.keys(), ...after.keys()]);
  let target = 0;
  for (const rate of [...rates].sort((left, right) => left - right)) {
    const drop = (before.get(rate) ?? 0) - (after.get(rate) ?? 0);
    if (rate === input.vatRate) {
      target = drop;
    } else if (drop !== 0) {
      throw new SubstitutionRefusedError(input.reference, {
        kind: "other_rate_moves",
        replacedRate: input.vatRate,
        rate,
      });
    }
  }
  if (target <= 0) {
    throw new SubstitutionRefusedError(input.reference, { kind: "no_target" });
  }
  return target;
}

/**
 * **Ce que la facture du mois compte, HT, pour ce seul bon** : la somme de
 * ses bases imposables, par `simulateInvoiceDossier` — le calcul même de la
 * facture, jamais un total recompté à côté. Pur.
 *
 * @throws {SubstitutionNoteTermsMissingError} un bon sans en-tête.
 */
export function invoicedPretaxCentsOf(context: InvoicedNoteContext, note: InvoicedNote): number {
  let total = 0;
  for (const base of taxableBasesOf(frozenOf(context, note, "as_invoiced")).values()) {
    total += base;
  }
  return total;
}

/** La base imposable de chaque taux, telle que la facture la calcule pour ce seul bon. */
function taxableBasesOf(order: FrozenInvoiceOrder): ReadonlyMap<number, number> {
  const { categories } = simulateInvoiceDossier([order]).invoice.vat;
  return new Map(categories.map((category) => [category.rate, category.taxableBaseCents]));
}

/**
 * Le bon tel que la facture le lit (`toBillableInvoiceOrder`) : ses lignes
 * parties, son en-tête, et ses remises avec leurs parts — celles que le
 * départ et la correction écrivent (`deliveryNoteDiscountPartsOf`).
 */
function frozenOf(
  input: InvoicedNoteContext,
  note: InvoicedNote,
  unsplit: UnsplitDiscounts = "refuse",
): FrozenInvoiceOrder {
  const { terms } = note;
  if (terms === null) {
    throw new SubstitutionNoteTermsMissingError(input.reference);
  }
  return {
    reference: input.reference,
    createdAt: input.createdAt,
    requestedDeliveryDate: null,
    lines: note.lines.filter((line) => line.quantity > 0).map(frozenLineOf),
    discountCents: terms.discountCents,
    basketDiscounts: basketDiscountsOf(input, note, terms.discountCents, unsplit),
    voucherDiscountCents: terms.voucherDiscountCents,
    deliveryFeeCents: terms.deliveryFeeCents,
    deliveryVatMode: deliveryVatModeOf(terms.deliveryVatMode),
    lateFeeCents: terms.lateFeeCents,
    lateFeeVatRate: lateFeeVatRateOf(terms.lateFeeAdjustment),
    // La facture ne relit ni les parts de TVA ni le total pour sa base.
    vatShares: null,
    vatCents: terms.vatCents,
    totalCents: terms.totalCents,
  };
}

function frozenLineOf(line: InvoicedNote["lines"][number]): FrozenInvoiceLine {
  return {
    sku: line.sku,
    productNameSnapshot: line.productName,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: String(line.vatRate),
    quantity: line.quantity,
    saleUnit: line.saleUnit,
    lineTotalCents: line.lineTotalCents,
    // `null` (bon d'avant E4a) : absent, c'est-à-dire éligible — comme la facture.
    ...(line.pickupDiscountEligible === null
      ? {}
      : { pickupDiscountEligible: line.pickupDiscountEligible }),
  };
}

/**
 * Les remises et leurs parts sur ce bon. Une remise sans part se découpe sur
 * le total de la remise, comme la facture le fait ; plusieurs remises sans
 * parts figées se liraient dans des parts que ce calcul ne voit pas : refusé.
 */
function basketDiscountsOf(
  input: InvoicedNoteContext,
  note: InvoicedNote,
  discountCents: number,
  unsplit: UnsplitDiscounts,
): readonly FrozenInvoiceDiscount[] {
  const parts = discountCents === 0 ? null : partsByDiscountOf(input, note, unsplit);
  return input.discounts.map((discount) => ({
    promotionId: discount.promotionId,
    label: discount.label,
    parts:
      parts === null || discount.orderDiscountId === null
        ? null
        : (parts.get(discount.orderDiscountId) ?? []),
  }));
}

function partsByDiscountOf(
  input: InvoicedNoteContext,
  note: InvoicedNote,
  unsplit: UnsplitDiscounts,
): ReadonlyMap<string, readonly FrozenInvoiceDiscountPart[]> | null {
  const parts = deliveryNoteDiscountPartsOf(note, input.discounts);
  if (parts.kind === "unrecorded") {
    if (unsplit === "refuse" && input.discounts.length >= CHAINED_DISCOUNTS) {
      throw new SubstitutionRefusedError(input.reference, { kind: "discounts_unsplit" });
    }
    return null;
  }
  const byDiscount = new Map<string, FrozenInvoiceDiscountPart[]>();
  for (const part of parts.parts) {
    const shares = part.vatShares.map((share) => ({
      rate: share.rate,
      amountCents: share.htCents,
    }));
    byDiscount.set(part.orderDiscountId, [
      ...(byDiscount.get(part.orderDiscountId) ?? []),
      ...shares,
    ]);
  }
  return byDiscount;
}

/** Comme la facture : une autre valeur se lit `null`, le taux normal. */
function deliveryVatModeOf(value: string | null): FrozenDeliveryVatMode | null {
  return value === "standard" || value === "follows_goods" ? value : null;
}

/** Le taux de la surtaxe figée ; illisible, `null` — la facture s'arrête alors sur une surtaxe. */
function lateFeeVatRateOf(value: unknown): number | null {
  const parsed = lateFeeAdjustmentSchema.safeParse(value);
  return parsed.success ? parsed.data.vatRatePercent : null;
}
