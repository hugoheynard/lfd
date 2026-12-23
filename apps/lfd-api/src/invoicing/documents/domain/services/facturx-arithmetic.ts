/**
 * **Les règles arithmétiques EN 16931**, rejouées sur le XML Factur-X que
 * `renderFacturXml` écrit — sans parseur ni dépendance : une lecture par
 * balises, suffisante pour CE rendu (aucun élément lu ici ne s'imbrique dans
 * lui-même), PAS pour un XML venu d'ailleurs.
 *
 * Ce qui est rejoué : BR-CO-10 à BR-CO-16 (BT-114, l'arrondi, compté quand il est écrit), BR-S-08 et BR-S-09 (arrondi au
 * centime près, quel que soit le sens d'arrondi), et, sur une ligne qui porte
 * une remise (BG-27) ou un frais (BG-28) en montant, `BT-131 =
 * arrondi(BT-129 × BT-146) − BT-136 + BT-141` au centime exact. Une ligne sans
 * l'un ni l'autre n'y est pas soumise : le HT d'un bon
 * tiré d'une étiquette TTC s'écarte par conception du produit quantité × prix
 * net (tolérance R120, `invoice-net-price.ts`). Ce qui ne l'est PAS
 * (2026-10-08) : tout le reste du Schematron CEN — présence et cardinalité
 * des éléments, listes de codes, identifiants, cohérence des catégories de
 * TVA avec les numéros de TVA (BR-S-02…), et le schéma XSD lui-même. Ils
 * attendent le Schematron officiel (lot E3b).
 *
 * Rend la liste des violations, vide quand tout tombe juste.
 *
 * @param admittedVatGapCents l'écart admis à BR-S-09, borne exclue, reçu de la
 *   pièce (`facturx-vat-gap.ts`) ; absent : le demi-centime.
 */
export function facturXArithmeticViolations(
  xml: string,
  admittedVatGapCents?: number,
): readonly string[] {
  const header = blocks(xml, "ram:ApplicableHeaderTradeSettlement")[0];
  if (header === undefined) {
    return ["règlement d'en-tête absent"];
  }
  const totals = blocks(header, "ram:SpecifiedTradeSettlementHeaderMonetarySummation")[0] ?? "";
  const read = new AmountReader();
  const lines = blocks(xml, "ram:IncludedSupplyChainTradeLineItem").map((item) => ({
    amount: read.cents(item, "ram:LineTotalAmount"),
    rate: read.basisPoints(item, "ram:RateApplicablePercent"),
  }));
  const parts = blocks(header, "ram:SpecifiedTradeAllowanceCharge").map((part) => ({
    isCharge: valueOf(part, "udt:Indicator") === "true",
    amount: read.cents(part, "ram:ActualAmount"),
    rate: read.basisPoints(part, "ram:RateApplicablePercent"),
  }));
  const taxes = blocks(header, "ram:ApplicableTradeTax").map((tax) => ({
    vat: read.cents(tax, "ram:CalculatedAmount"),
    base: read.cents(tax, "ram:BasisAmount"),
    rate: read.basisPoints(tax, "ram:RateApplicablePercent"),
  }));
  const sums: Summation = {
    lines: read.cents(totals, "ram:LineTotalAmount"),
    charges: read.cents(totals, "ram:ChargeTotalAmount"),
    allowances: read.cents(totals, "ram:AllowanceTotalAmount"),
    taxBasis: read.cents(totals, "ram:TaxBasisTotalAmount"),
    tax: read.cents(totals, "ram:TaxTotalAmount"),
    grand: read.cents(totals, "ram:GrandTotalAmount"),
    // BT-113 est facultatif : absent, rien n'a été payé d'avance.
    prepaid:
      valueOf(totals, "ram:TotalPrepaidAmount") === null
        ? 0
        : read.cents(totals, "ram:TotalPrepaidAmount"),
    // BT-114 est facultatif : absent, l'arrondi est nul.
    rounding:
      valueOf(totals, "ram:RoundingAmount") === null ? 0 : read.cents(totals, "ram:RoundingAmount"),
    due: read.cents(totals, "ram:DuePayableAmount"),
  };
  const lineAllowanceViolations = blocks(xml, "ram:IncludedSupplyChainTradeLineItem").flatMap(
    (item, index) => lineAllowanceRule(item, index, read),
  );
  return [
    ...read.errors,
    ...lineAllowanceViolations,
    ...documentRules(sums, lines, parts, taxes),
    ...taxes.flatMap((tax) => rateRules(tax, lines, parts, admittedVatGapCents)),
  ];
}

interface Summation {
  readonly lines: number;
  readonly charges: number;
  readonly allowances: number;
  readonly taxBasis: number;
  readonly tax: number;
  readonly grand: number;
  readonly prepaid: number;
  readonly rounding: number;
  readonly due: number;
}

interface Rated {
  readonly amount: number;
  readonly rate: number;
}

interface AllowanceCharge extends Rated {
  readonly isCharge: boolean;
}

interface TaxSubtotal {
  readonly vat: number;
  readonly base: number;
  readonly rate: number;
}

const HUNDREDTHS = 100;
const BASIS_POINTS_SCALE = 10_000;
/** Une demi-unité de centime, à l'échelle centimes × points de base. */
const HALF_CENT_SCALED = BASIS_POINTS_SCALE / 2;

function documentRules(
  sums: Summation,
  lines: readonly Rated[],
  parts: readonly AllowanceCharge[],
  taxes: readonly TaxSubtotal[],
): readonly string[] {
  const rules: readonly (readonly [string, number, number])[] = [
    ["BR-CO-10 Σ BT-131 = BT-106", total(lines.map((l) => l.amount)), sums.lines],
    ["BR-CO-11 Σ BT-92 = BT-107", total(amountsOf(parts, false)), sums.allowances],
    ["BR-CO-12 Σ BT-99 = BT-108", total(amountsOf(parts, true)), sums.charges],
    [
      "BR-CO-13 BT-109 = BT-106 − BT-107 + BT-108",
      sums.lines - sums.allowances + sums.charges,
      sums.taxBasis,
    ],
    ["BR-CO-14 Σ BT-117 = BT-110", total(taxes.map((t) => t.vat)), sums.tax],
    ["BR-CO-15 BT-112 = BT-109 + BT-110", sums.taxBasis + sums.tax, sums.grand],
    [
      "BR-CO-16 BT-115 = BT-112 − BT-113 + BT-114",
      sums.grand - sums.prepaid + sums.rounding,
      sums.due,
    ],
  ];
  return rules
    .filter(([, expected, written]) => expected !== written)
    .map(
      ([rule, expected, written]) =>
        `${rule} : attendu ${String(expected)} c, écrit ${String(written)} c`,
    );
}

/** BR-S-08 (base du taux) et BR-S-09 (TVA = base × taux, au centime près). */
function rateRules(
  tax: TaxSubtotal,
  lines: readonly Rated[],
  parts: readonly AllowanceCharge[],
  admittedVatGapCents: number | undefined,
): readonly string[] {
  const atRate = <T extends Rated>(items: readonly T[]): readonly T[] =>
    items.filter((item) => item.rate === tax.rate);
  const ratedParts = atRate(parts);
  const expectedBase =
    total(atRate(lines).map((l) => l.amount)) -
    total(amountsOf(ratedParts, false)) +
    total(amountsOf(ratedParts, true));
  const violations: string[] = [];
  const label = `taux ${String(tax.rate)} pb`;
  if (expectedBase !== tax.base) {
    violations.push(
      `BR-S-08 ${label} : base attendue ${String(expectedBase)} c, écrite ${String(tax.base)} c`,
    );
  }
  const gap = Math.abs(tax.vat * BASIS_POINTS_SCALE - tax.base * tax.rate);
  const stands =
    admittedVatGapCents === undefined
      ? gap <= HALF_CENT_SCALED
      : gap < admittedVatGapCents * BASIS_POINTS_SCALE;
  if (!stands) {
    violations.push(
      `BR-S-09 ${label} : TVA ${String(tax.vat)} c ≠ arrondi(${String(tax.base)} c × taux)`,
    );
  }
  return violations;
}

/** Un millième de quantité × un cent-millième d'euro = 10⁻⁸ € ; un centime = 10⁶ de ces unités. */
const LINE_PRODUCT_PER_CENT = 1_000_000n;

/**
 * La ligne qui porte une remise ou un frais en montant : son HT est le produit
 * arrondi au centime, demi vers le haut, moins la remise, plus le frais (BR-DEC-23 : deux
 * décimales).
 */
function lineAllowanceRule(item: string, index: number, read: AmountReader): readonly string[] {
  const settlement = blocks(item, "ram:SpecifiedLineTradeSettlement")[0] ?? "";
  const allowances = blocks(settlement, "ram:SpecifiedTradeAllowanceCharge");
  if (allowances.length === 0) {
    return [];
  }
  const quantity = fixed(valueOf(item, "ram:BilledQuantity"), 3);
  const netPrice = fixed(
    valueOf(blocks(item, "ram:NetPriceProductTradePrice")[0] ?? "", "ram:ChargeAmount"),
    5,
  );
  if (quantity === null || netPrice === null) {
    return [`ligne ${String(index + 1)} : BT-129 ou BT-146 illisible`];
  }
  const product = quantity * netPrice;
  const roundedCents = Number((product + LINE_PRODUCT_PER_CENT / 2n) / LINE_PRODUCT_PER_CENT);
  const adjustment = total(
    allowances.map((part) => {
      const amount = read.cents(part, "ram:ActualAmount");
      return valueOf(part, "udt:Indicator") === "true" ? amount : -amount;
    }),
  );
  const expected = roundedCents + adjustment;
  const written = read.cents(settlement, "ram:LineTotalAmount");
  return expected === written
    ? []
    : [
        `BT-131 ligne ${String(index + 1)} : attendu arrondi(BT-129 × BT-146) − BT-136 + BT-141 = ${String(expected)} c, écrit ${String(written)} c`,
      ];
}

/** Un décimal positif lu en entier à `digits` décimales, sans flottant ; `null` s'il est illisible. */
function fixed(raw: string | null, digits: number): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(raw ?? "");
  if (match === null) {
    return null;
  }
  const decimals = match[2] ?? "";
  if (decimals.length > digits) {
    return null;
  }
  return BigInt(`${match[1] ?? "0"}${decimals.padEnd(digits, "0")}`);
}

function amountsOf(parts: readonly AllowanceCharge[], isCharge: boolean): readonly number[] {
  return parts.filter((part) => part.isCharge === isCharge).map((part) => part.amount);
}

function total(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

/** Lit des décimaux en entiers (centimes, points de base) et garde ce qui est illisible. */
class AmountReader {
  readonly errors: string[] = [];

  cents(block: string, tag: string): number {
    return this.scaled(block, tag);
  }

  basisPoints(block: string, tag: string): number {
    return this.scaled(block, tag);
  }

  /** Deux décimales exactement, lues sans flottant : `12.34` → 1234. */
  private scaled(block: string, tag: string): number {
    const raw = valueOf(block, tag);
    const match = /^(-?)(\d+)\.(\d{2})$/u.exec(raw ?? "");
    if (match === null) {
      this.errors.push(`${tag} illisible : « ${raw ?? "absent"} »`);
      return 0;
    }
    const magnitude = Number(match[2]) * HUNDREDTHS + Number(match[3]);
    return match[1] === "-" ? -magnitude : magnitude;
  }
}

function blocks(xml: string, tag: string): readonly string[] {
  const pattern = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "gu");
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? "");
}

function valueOf(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "u").exec(block);
  return match?.[1] ?? null;
}
