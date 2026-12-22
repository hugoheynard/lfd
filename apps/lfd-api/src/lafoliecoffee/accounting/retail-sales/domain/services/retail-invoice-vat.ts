import type { InvoiceVatBreakdown, InvoiceVatCategory, InvoiceVatPart } from "@lfd/money";

import type { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";

/**
 * **La ventilation de la facture d'une vente à un particulier** : HT et TVA de
 * chaque taux REPRIS de la vente, jamais recalculés. Recalculée sur le HT, la TVA
 * tomberait un centime sous ce que le client a payé environ une fois sur deux
 * (`documentation/pricing/centime-et-tva/le-ttc-fait-foi.md`).
 *
 * Les articles portent leur HT figé. Une remise, un bon de fidélité ou un port
 * qui touchent plusieurs taux ne gardent que leur total : `computed` les partage
 * au prorata, et ce partage peut s'écarter d'un centime du HT de chaque taux. Les
 * centimes passent alors d'un taux à l'autre DANS le même terme : son total ne
 * change pas, et marchandise − remises + frais fait le HT du taux (BR-S-08).
 *
 * @param computed la facture calculée des mêmes articles, d'où viennent les termes.
 * @returns `null` : les articles, remises et port ne font pas la vente.
 */
export function retailInvoiceVat(
  amounts: RetailSaleAmounts,
  computed: InvoiceVatBreakdown,
): InvoiceVatBreakdown | null {
  const rates = new Set(computed.categories.map((category) => category.rate));
  if (
    computed.taxableBaseCents !== amounts.htCents ||
    amounts.rates.some((part) => !rates.has(part.rate))
  ) {
    return null;
  }
  const drafts = computed.categories.map((category): RateDraft => ({
    rate: category.rate,
    goodsHtCents: category.goodsHtCents,
    targetCents: amounts.rates.find((part) => part.rate === category.rate)?.htCents ?? 0,
    allowances: category.allowances.map((part) => ({ ...part })),
    charges: category.charges.map((part) => ({ ...part })),
  }));
  if (!settle(drafts)) {
    return null;
  }
  return totalsOf(
    drafts.map(({ rate, goodsHtCents, targetCents, allowances, charges }) => ({
      rate,
      goodsHtCents,
      allowances,
      charges,
      taxableBaseCents: targetCents,
      vatCents: amounts.vatOf(rate),
    })),
  );
}

/** Des montants de vente sous la forme d'une ventilation : ce qu'un mouvement retire. */
export function vatBreakdownOfSale(amounts: RetailSaleAmounts): InvoiceVatBreakdown {
  return totalsOf(
    amounts.rates.map((part) => ({
      rate: part.rate,
      goodsHtCents: part.htCents,
      allowances: [],
      charges: [],
      taxableBaseCents: part.htCents,
      vatCents: part.vatCents,
    })),
  );
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Un taux en cours de réglage : ses parts bougent, son HT visé non. */
interface RateDraft {
  readonly rate: number;
  readonly goodsHtCents: number;
  readonly targetCents: number;
  readonly allowances: readonly Mutable<InvoiceVatPart>[];
  readonly charges: readonly Mutable<InvoiceVatPart>[];
}

/** Ce qui manque à la base du taux pour faire son HT ; négatif : elle le dépasse. */
function missingCents(draft: RateDraft): number {
  return draft.targetCents - (draft.goodsHtCents - sumOf(draft.allowances) + sumOf(draft.charges));
}

/** Amène chaque taux à son HT, centime par centime ; `false` : aucun terme ne le permet. */
function settle(drafts: readonly RateDraft[]): boolean {
  for (;;) {
    const short = drafts.find((draft) => missingCents(draft) > 0);
    const over = drafts.find((draft) => missingCents(draft) < 0);
    if (short === undefined && over === undefined) {
      return true;
    }
    if (short === undefined || over === undefined || !moveCent(over, short, drafts)) {
      return false;
    }
  }
}

/**
 * Passe un centime de base du taux qui dépasse à celui qui manque : par un terme
 * qui touche déjà les deux, à défaut par un taux intermédiaire, à défaut par un
 * terme qui n'en touche qu'un.
 */
function moveCent(over: RateDraft, short: RateDraft, drafts: readonly RateDraft[]): boolean {
  const direct = sharedMove(over, short);
  if (direct !== null) {
    direct();
    return true;
  }
  for (const between of drafts) {
    const first = between === over || between === short ? null : sharedMove(over, between);
    const second = first === null ? null : sharedMove(between, short);
    if (first !== null && second !== null) {
      first();
      second();
      return true;
    }
  }
  const last = looseMove(over, short);
  last?.();
  return last !== null;
}

/** Le terme présent aux deux taux ; `null` s'il n'y en a pas. */
function sharedMove(from: RateDraft, to: RateDraft): (() => void) | null {
  return move(from, to, (giver, taker) => giver.amountCents > 0 && taker.amountCents > 0);
}

function looseMove(from: RateDraft, to: RateDraft): (() => void) | null {
  return move(from, to, (giver) => giver.amountCents > 0);
}

/** Moins de base en `from`, autant de plus en `to` : une remise y va, ou un frais en part. */
function move(
  from: RateDraft,
  to: RateDraft,
  admits: (giver: InvoiceVatPart, taker: InvoiceVatPart) => boolean,
): (() => void) | null {
  const pairs = [
    ...to.allowances.map((giver, index) => ({ giver, taker: from.allowances[index] })),
    ...from.charges.map((giver, index) => ({ giver, taker: to.charges[index] })),
  ];
  for (const { giver, taker } of pairs) {
    if (taker !== undefined && admits(giver, taker)) {
      return () => {
        giver.amountCents -= 1;
        taker.amountCents += 1;
      };
    }
  }
  return null;
}

function totalsOf(categories: readonly InvoiceVatCategory[]): InvoiceVatBreakdown {
  const sum = (pick: (category: InvoiceVatCategory) => number): number =>
    categories.reduce((total, category) => total + pick(category), 0);
  const taxableBaseCents = sum((category) => category.taxableBaseCents);
  const vatCents = sum((category) => category.vatCents);
  return {
    categories,
    goodsHtCents: sum((category) => category.goodsHtCents),
    allowancesCents: sum((category) => sumOf(category.allowances)),
    chargesCents: sum((category) => sumOf(category.charges)),
    taxableBaseCents,
    vatCents,
    totalCents: taxableBaseCents + vatCents,
  };
}

function sumOf(parts: readonly InvoiceVatPart[]): number {
  return parts.reduce((total, part) => total + part.amountCents, 0);
}
