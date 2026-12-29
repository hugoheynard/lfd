import type {
  ManualAmountPayload,
  ManualEntryPayload,
  ManualLinePayload,
  PreviewManualInvoicePayload,
} from '@lfd/backoffice-contracts';

import { centsOf } from '../../comptabilite/cents-field';
import { basisPointsOf } from '../../comptabilite/invoice-payment-terms-wording';
import { millicentsOf } from '../../commercial/tarification/grille/price-field';

/**
 * **Le brouillon d'une facture libre**, tel qu'on le tape, et sa traduction
 * vers la saisie que le serveur calcule (`plan-facture-libre.md`, § 2.9).
 *
 * Les champs restent des chaînes tant qu'on tape : un champ vidé doit pouvoir
 * rester vide. La traduction lit chaque chiffre sans flottant (`millicentsOf`,
 * `centsOf`, `basisPointsOf`) et nomme le premier champ illisible ; elle ne
 * calcule AUCUN montant — remises, ventilation et totaux sont ceux de
 * l'aperçu serveur, la même arithmétique que l'émission.
 */

export type DraftUnit = 'H87' | 'KGM';
export type DraftDiscountKind = 'none' | 'percent' | 'amount';

/** Une remise saisie : son genre, et sa valeur en chaîne (« 10 », « 12,50 »). */
export interface DraftDiscount {
  readonly kind: DraftDiscountKind;
  readonly value: string;
}

/** L'article de catalogue d'une ligne, et d'où vient son prix. */
export interface DraftCatalogueArticle {
  readonly reference: string;
  /** `buyer` : proposé pour l'acheteur, redemandé si la saisie change ; `manual` : tapé. */
  readonly priceOrigin: 'buyer' | 'manual';
}

export interface DraftLine {
  readonly key: string;
  readonly articleId: string | null;
  readonly catalogue: DraftCatalogueArticle | null;
  /** Pourquoi le prix de l'acheteur manque ; `null` : rien à dire. */
  readonly priceNote: string | null;
  readonly label: string;
  readonly unitCode: DraftUnit;
  /** En pièces ou en kilos, virgule admise (« 1,250 »). */
  readonly quantity: string;
  /** Le PU HT en euros, cinq décimales au plus. */
  readonly unitPrice: string;
  /** En pourcentage (`5.5`) ; `null` tant qu'il n'est pas choisi. */
  readonly vatRate: number | null;
  /** Un pourcentage, ou un rabais unitaire en euros (cinq décimales au plus). */
  readonly discount: DraftDiscount;
}

export interface DraftGroup {
  readonly key: string;
  readonly heading: string;
  readonly lines: readonly DraftLine[];
  /** Un pourcentage, ou un montant en euros au centime. */
  readonly discount: DraftDiscount;
}

export type DraftEntry =
  | { readonly kind: 'line'; readonly line: DraftLine }
  | { readonly kind: 'group'; readonly group: DraftGroup };

/** Un frais libre : un taux choisi, ou `prorata` des bases. */
export interface DraftFee {
  readonly key: string;
  readonly label: string;
  readonly amount: string;
  readonly vatRate: number | 'prorata' | null;
}

/** Ce que le calcul lit : les entrées, les remises et frais de document. */
export interface CalculationDraft {
  /** Celle d'un devis d'avant ; une saisie neuve n'en a pas. */
  readonly activityId: string | null;
  readonly entries: readonly DraftEntry[];
  readonly documentDiscount: DraftDiscount;
  /** La livraison en euros ; vide, aucune. */
  readonly delivery: string;
  readonly fees: readonly DraftFee[];
  readonly offered: boolean;
}

export type Translated<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: string };

const THOUSANDTHS_PER_UNIT = 1000;
const QUANTITY = /^(\d*)(?:[.,](\d{0,3}))?$/u;

/** « 1,25 » → 1250 millièmes. `null` si illisible, nul, ou plus fin que le millième. */
export function thousandthsOf(raw: string): number | null {
  const match = QUANTITY.exec(raw.trim());
  if (match === null) {
    return null;
  }
  const [, whole = '', fraction = ''] = match;
  if (whole === '' && fraction === '') {
    return null;
  }
  const value =
    Number(whole === '' ? '0' : whole) * THOUSANDTHS_PER_UNIT + Number(fraction.padEnd(3, '0'));
  return value > 0 ? value : null;
}

/** Une ligne vierge, pièce par défaut (`H87`, § 2.12 bis). */
export function blankLine(key: string): DraftLine {
  return {
    key,
    articleId: null,
    catalogue: null,
    priceNote: null,
    label: '',
    unitCode: 'H87',
    quantity: '1',
    unitPrice: '',
    vatRate: null,
    discount: { kind: 'none', value: '' },
  };
}

export const NO_DISCOUNT: DraftDiscount = { kind: 'none', value: '' };

/** Le libellé d'une ligne dans un refus : son rang, et son intitulé s'il est tapé. */
function lineName(rank: number, line: DraftLine): string {
  const label = line.label.trim();
  return label === '' ? `Ligne ${String(rank)}` : `Ligne ${String(rank)} (« ${label} »)`;
}

/** Une remise de ligne : le montant est un rabais UNITAIRE, en millicentimes (§ 2.12 ter). */
function lineDiscountOf(discount: DraftDiscount): Translated<ManualAmountPayload | undefined> {
  if (discount.kind === 'none') {
    return { ok: true, value: undefined };
  }
  if (discount.kind === 'percent') {
    const basisPoints = basisPointsOf(discount.value);
    return basisPoints === null
      ? { ok: false, problem: 'remise en % illisible' }
      : { ok: true, value: { kind: 'percent', basisPoints } };
  }
  const millicents = millicentsOf(discount.value);
  return millicents === null
    ? { ok: false, problem: 'rabais unitaire illisible' }
    : { ok: true, value: { kind: 'amount', value: millicents } };
}

/** Une remise de groupe ou de facture : le montant est en centimes. */
function documentDiscountOf(discount: DraftDiscount): Translated<ManualAmountPayload | undefined> {
  if (discount.kind === 'none') {
    return { ok: true, value: undefined };
  }
  if (discount.kind === 'percent') {
    const basisPoints = basisPointsOf(discount.value);
    return basisPoints === null
      ? { ok: false, problem: 'remise en % illisible' }
      : { ok: true, value: { kind: 'percent', basisPoints } };
  }
  const cents = centsOf(discount.value);
  return cents === null
    ? { ok: false, problem: 'montant de remise illisible (en euros, au centime)' }
    : { ok: true, value: { kind: 'amount', value: cents } };
}

function lineOf(rank: number, line: DraftLine): Translated<ManualLinePayload> {
  const name = lineName(rank, line);
  if (line.label.trim() === '') {
    return { ok: false, problem: `${name} : choisissez un article, ou tapez son intitulé.` };
  }
  const quantityThousandths = thousandthsOf(line.quantity);
  if (quantityThousandths === null) {
    return { ok: false, problem: `${name} : quantité illisible (trois décimales au plus).` };
  }
  const unitPriceMillicents = millicentsOf(line.unitPrice);
  if (unitPriceMillicents === null) {
    return { ok: false, problem: `${name} : prix unitaire HT illisible.` };
  }
  if (line.vatRate === null) {
    return { ok: false, problem: `${name} : le taux de TVA manque.` };
  }
  const discount = lineDiscountOf(line.discount);
  if (!discount.ok) {
    return { ok: false, problem: `${name} : ${discount.problem}.` };
  }
  return {
    ok: true,
    value: {
      ...(line.articleId === null ? {} : { articleId: line.articleId }),
      ...(line.catalogue === null
        ? {}
        : { catalogue: { source: 'folie_coffee', ...line.catalogue } }),
      label: line.label.trim(),
      unitCode: line.unitCode,
      quantityThousandths,
      unitPriceMillicents,
      vatRate: line.vatRate,
      ...(discount.value === undefined ? {} : { discount: discount.value }),
    },
  };
}

function entriesOf(entries: readonly DraftEntry[]): Translated<ManualEntryPayload[]> {
  const translated: ManualEntryPayload[] = [];
  let rank = 0;
  for (const entry of entries) {
    if (entry.kind === 'line') {
      rank += 1;
      const line = lineOf(rank, entry.line);
      if (!line.ok) {
        return line;
      }
      translated.push({ kind: 'line', line: line.value });
      continue;
    }
    const { group } = entry;
    const heading = group.heading.trim();
    if (heading === '') {
      return { ok: false, problem: "Un groupe n'a pas d'intitulé." };
    }
    if (group.lines.length === 0) {
      return { ok: false, problem: `Le groupe « ${heading} » n'a aucune ligne.` };
    }
    const lines: ManualLinePayload[] = [];
    for (const draftLine of group.lines) {
      rank += 1;
      const line = lineOf(rank, draftLine);
      if (!line.ok) {
        return line;
      }
      lines.push(line.value);
    }
    const discount = documentDiscountOf(group.discount);
    if (!discount.ok) {
      return { ok: false, problem: `Groupe « ${heading} » : ${discount.problem}.` };
    }
    translated.push({
      kind: 'group',
      heading,
      lines,
      ...(discount.value === undefined ? {} : { discount: discount.value }),
    });
  }
  return { ok: true, value: translated };
}

function feesOf(
  fees: readonly DraftFee[],
): Translated<NonNullable<PreviewManualInvoicePayload['fees']>> {
  const translated: NonNullable<PreviewManualInvoicePayload['fees']>[number][] = [];
  for (const fee of fees) {
    const label = fee.label.trim();
    const name = label === '' ? 'Un frais' : `Le frais « ${label} »`;
    if (label === '') {
      return { ok: false, problem: "Un frais n'a pas d'intitulé." };
    }
    const amountCents = centsOf(fee.amount);
    if (amountCents === null) {
      return { ok: false, problem: `${name} : montant HT illisible (en euros, au centime).` };
    }
    if (fee.vatRate === null) {
      return { ok: false, problem: `${name} : choisissez un taux, ou le prorata.` };
    }
    translated.push(
      fee.vatRate === 'prorata'
        ? { label, amountCents }
        : { label, amountCents, vatRate: fee.vatRate },
    );
  }
  return { ok: true, value: translated };
}

/**
 * Le brouillon → la saisie du calcul (`POST …/preview`), ou le premier champ
 * à reprendre. Aucun montant n'y est calculé : seulement lu.
 */
export function calculationOf(draft: CalculationDraft): Translated<PreviewManualInvoicePayload> {
  if (draft.entries.length === 0) {
    return { ok: false, problem: 'Ajoutez au moins une ligne.' };
  }
  const entries = entriesOf(draft.entries);
  if (!entries.ok) {
    return entries;
  }
  const documentDiscount = documentDiscountOf(draft.documentDiscount);
  if (!documentDiscount.ok) {
    return { ok: false, problem: `Remise sur la facture : ${documentDiscount.problem}.` };
  }
  let deliveryCents: number | null = null;
  if (draft.delivery.trim() !== '') {
    deliveryCents = centsOf(draft.delivery);
    if (deliveryCents === null) {
      return { ok: false, problem: 'Livraison : montant HT illisible (en euros, au centime).' };
    }
  }
  const fees = feesOf(draft.fees);
  if (!fees.ok) {
    return fees;
  }
  return {
    ok: true,
    value: {
      ...(draft.activityId === null ? {} : { activityId: draft.activityId }),
      entries: entries.value,
      ...(documentDiscount.value === undefined ? {} : { documentDiscount: documentDiscount.value }),
      ...(deliveryCents === null ? {} : { deliveryCents }),
      ...(fees.value.length === 0 ? {} : { fees: fees.value }),
      ...(draft.offered ? { offered: true } : {}),
    },
  };
}
