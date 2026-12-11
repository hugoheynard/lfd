import {
  fractionByBasisPoints,
  fromCents,
  invoiceVatBreakdown,
  roundToCents,
  splitCents,
  type RatedCents,
} from "@lfd/money";

import {
  InvalidManualInvoiceError,
  ManualDiscountRoundsToZeroError,
  ManualDocumentDiscountTooLargeError,
  ProratedChargeWithoutBaseError,
} from "../errors/manual-invoice-errors.js";
import { ManualAmount } from "../value-objects/manual-amount.js";
import type {
  ManualDocumentLine,
  ManualFeeInput,
  ManualInvoiceBody,
  ManualInvoiceInput,
} from "./manual-invoice-input.js";
import { manualDocumentLines } from "./manual-invoice-lines.js";

/** Les clés des parts de document : elles nomment les motifs (BT-97, BT-104) dans le corps v3. */
export const DOCUMENT_DISCOUNT_KEY = "document_discount";
export const DELIVERY_KEY = "delivery";
export const FEE_KEY_PREFIX = "fee_";

const DOCUMENT_DISCOUNT_REASON = "Remise sur la facture";
const DELIVERY_REASON = "Livraison";

type Reason = ManualInvoiceBody["allowanceChargeReasons"][number];

/**
 * **Le calcul de la facture libre** (`plan-facture-libre.md`, § 2.9), pur :
 * remise de ligne, remise de groupe, remise sur la facture par taux, puis
 * livraison et frais. Le HT de chaque ligne s'arrondit au centime une fois ;
 * la TVA se calcule une fois par taux sur la base arrondie
 * (`invoiceVatBreakdown`). Rien ne passe par `splitOrderByRate`, qui borne
 * une remise en silence : ici, une remise trop forte est refusée et nommée.
 *
 * @throws {ManualInvoiceWithoutLinesError}
 * @throws {InvalidManualInvoiceError}
 * @throws {ManualLineDiscountTooLargeError}
 * @throws {ManualGroupDiscountTooLargeError}
 * @throws {ManualDocumentDiscountTooLargeError}
 * @throws {ProratedChargeWithoutBaseError}
 */
export function calculateManualInvoice(input: ManualInvoiceInput): ManualInvoiceBody {
  const lines = manualDocumentLines(input);
  const goodsByRate = basesByRate(lines);
  const allowance = documentDiscount(input.documentDiscount, goodsByRate);
  const afterDiscount = new Map(
    [...goodsByRate].map(([rate, base]) => [
      rate,
      base - (allowance?.byRate.find((part) => part.vatRate === rate)?.amountCents ?? 0),
    ]),
  );
  const charges = documentCharges(input, afterDiscount);
  const reasons: Reason[] = [];
  if (allowance !== null) {
    reasons.push({ isCharge: false, key: DOCUMENT_DISCOUNT_KEY, reason: allowance.reason });
  }
  reasons.push(...charges.map(({ key, reason }) => ({ isCharge: true, key, reason })));
  return {
    lines,
    allowanceChargeReasons: reasons,
    vat: invoiceVatBreakdown({
      goods: lines.map((line) => ({ htCents: line.amountCents, vatRate: line.vatRate })),
      allowances:
        allowance === null ? [] : [{ key: DOCUMENT_DISCOUNT_KEY, byRate: allowance.byRate }],
      charges: charges.map(({ key, byRate }) => ({ key, byRate })),
    }),
  };
}

/** La base HT de chaque taux après les étapes 1 et 2, du plus bas au plus haut. */
function basesByRate(lines: readonly ManualDocumentLine[]): ReadonlyMap<number, number> {
  const byRate = new Map<number, number>();
  for (const line of [...lines].sort((left, right) => left.vatRate - right.vatRate)) {
    byRate.set(line.vatRate, (byRate.get(line.vatRate) ?? 0) + line.amountCents);
  }
  return byRate;
}

interface RatedPart {
  readonly byRate: readonly RatedCents[];
  readonly reason: string;
}

/**
 * Étape 3 : un pourcentage s'applique à la base de chaque taux et s'arrondit
 * par taux ; un montant se répartit au prorata des bases, le reste au taux de
 * plus fort reste. Une part qui atteint la base de son taux est refusée.
 */
function documentDiscount(
  discount: ManualAmount | undefined,
  bases: ReadonlyMap<number, number>,
): RatedPart | null {
  if (discount === undefined) {
    return null;
  }
  const { value } = discount;
  const parts =
    value.kind === "percent"
      ? new Map(
          [...bases].map(([rate, base]) => [
            rate,
            roundToCents(fractionByBasisPoints(fromCents(base), value.basisPoints)),
          ]),
        )
      : splitCents(value.value, weightsOf(bases));
  for (const [rate, base] of bases) {
    const part = parts.get(rate) ?? 0;
    if (part > 0 && part >= base) {
      throw new ManualDocumentDiscountTooLargeError(rate);
    }
  }
  if (value.kind === "amount" && sumOf(bases) === 0) {
    throw new ManualDocumentDiscountTooLargeError(bases.keys().next().value ?? 0);
  }
  const byRate = ratedOf(parts);
  if (byRate.length === 0) {
    throw new ManualDiscountRoundsToZeroError(
      value.kind === "percent"
        ? ManualAmount.percentLabel(value.basisPoints)
        : `${String(value.value)} c`,
      "sur la facture",
    );
  }
  return {
    byRate,
    reason:
      value.kind === "percent"
        ? `${DOCUMENT_DISCOUNT_REASON} (${ManualAmount.percentLabel(value.basisPoints)})`
        : DOCUMENT_DISCOUNT_REASON,
  };
}

interface KeyedCharge extends RatedPart {
  readonly key: string;
}

/** Étape 4 : la livraison au prorata, puis chaque frais à son taux ou au prorata. */
function documentCharges(
  input: ManualInvoiceInput,
  bases: ReadonlyMap<number, number>,
): readonly KeyedCharge[] {
  const charges: KeyedCharge[] = [];
  if (input.deliveryCents !== undefined) {
    const amount = positiveCents(input.deliveryCents, DELIVERY_REASON);
    charges.push({
      key: DELIVERY_KEY,
      reason: DELIVERY_REASON,
      byRate: prorated(amount, bases, DELIVERY_REASON),
    });
  }
  (input.fees ?? []).forEach((fee, index) => {
    charges.push({ key: `${FEE_KEY_PREFIX}${String(index + 1)}`, ...feePart(fee, bases) });
  });
  return charges;
}

function feePart(fee: ManualFeeInput, bases: ReadonlyMap<number, number>): RatedPart {
  const reason = fee.label.trim();
  if (reason === "") {
    throw new InvalidManualInvoiceError("un frais", "un frais porte un intitulé");
  }
  const amount = positiveCents(fee.amountCents, reason);
  if (fee.vatRate === undefined) {
    return { reason, byRate: prorated(amount, bases, reason) };
  }
  if (!Number.isFinite(fee.vatRate) || fee.vatRate < 0) {
    throw new InvalidManualInvoiceError(`frais « ${reason} »`, "le taux de TVA est impossible");
  }
  return { reason, byRate: [{ vatRate: fee.vatRate, amountCents: amount }] };
}

/** Au prorata de l'assiette après remises (`splitCents`) ; une assiette nulle est refusée. */
function prorated(
  amountCents: number,
  bases: ReadonlyMap<number, number>,
  charge: string,
): readonly RatedCents[] {
  if (sumOf(bases) <= 0) {
    throw new ProratedChargeWithoutBaseError(charge);
  }
  return ratedOf(splitCents(amountCents, weightsOf(bases)));
}

function positiveCents(cents: number, subject: string): number {
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new InvalidManualInvoiceError(
      `« ${subject} »`,
      "le montant HT est en centimes entiers, strictement positifs : le saisir, ou retirer ce frais",
    );
  }
  return cents;
}

function weightsOf(bases: ReadonlyMap<number, number>): ReadonlyMap<number, bigint> {
  return new Map([...bases].map(([rate, base]) => [rate, BigInt(base)]));
}

function sumOf(bases: ReadonlyMap<number, number>): number {
  return [...bases.values()].reduce((total, base) => total + base, 0);
}

function ratedOf(parts: ReadonlyMap<number, number>): readonly RatedCents[] {
  return [...parts]
    .filter(([, amountCents]) => amountCents > 0)
    .sort(([left], [right]) => left - right)
    .map(([vatRate, amountCents]) => ({ vatRate, amountCents }));
}
