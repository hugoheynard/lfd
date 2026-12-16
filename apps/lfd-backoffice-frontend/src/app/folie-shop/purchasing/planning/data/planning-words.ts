import type {
  FolieShopForecastGap,
  FolieShopLocalizedText,
  FolieShopPermanentNeedBasis,
  FolieShopPlannedProductView,
  FolieShopPurchaseProposalLineView,
  FolieShopSalesPlanGap,
  FolieShopSeasonNeedBasis,
  FolieShopSizeWeight,
  FolieShopSupplyPosition,
} from '@lfd/backoffice-contracts';

import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { piecesLabel } from '../../data/order-words';

const DECIMAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const PERMILLE_PER_PERCENT = 10;

/** Un article vendu une fois par trimestre ne se lit pas « 0 pièce par semaine ». */
const SMALLEST_SHOWN = 0.1;

/** Des pièces par semaine, « 3,5 » ; sans historique, aucun chiffre. */
export function velocityLabel(piecesPerWeek: number | null): string {
  if (piecesPerWeek === null) {
    return 'Pas encore connu';
  }
  if (piecesPerWeek === 0) {
    return 'Aucune vente';
  }
  return piecesPerWeek < SMALLEST_SHOWN ? 'Moins de 0,1' : DECIMAL.format(piecesPerWeek);
}

/** « 1 semaine », « 8,5 semaines ». */
export function weeksLabel(weeks: number): string {
  return `${DECIMAL.format(weeks)} ${weeks >= 2 ? 'semaines' : 'semaine'}`;
}

/** Des millièmes → « 46,3 % » ; `null` : rien n'est reçu, il n'y a pas de part. */
export function shareLabel(permille: number | null): string {
  if (permille === null) {
    return 'Rien reçu';
  }
  const whole = Math.trunc(permille / PERMILLE_PER_PERCENT);
  const tenth = permille % PERMILLE_PER_PERCENT;
  return `${String(whole)}${tenth === 0 ? '' : `,${String(tenth)}`}\u00a0%`;
}

/** Le catalogue ne connaît plus ce produit, ou cette catégorie. */
export function knownName(name: FolieShopLocalizedText | null): string {
  return name?.fr ?? 'Supprimé du catalogue';
}

/** « S × 1, M × 2, L × 2 ». */
export function curveLabel(weights: readonly FolieShopSizeWeight[]): string {
  return weights.map(({ sizeCode, weight }) => `${sizeCode} × ${String(weight)}`).join(', ');
}

/** D'où vient la répartition entre les tailles. */
export function curveSourceLabel({ curve }: FolieShopPlannedProductView): string | null {
  if (curve === null) {
    return null;
  }
  return curve.source === 'entered'
    ? `Tailles réparties selon la courbe réglée : ${curveLabel(curve.weights)}.`
    : `Tailles réparties comme les saisons passées : ${piecesLabel(curve.observedPieces ?? 0)} vendues.`;
}

/** Ce que les produits de référence ont vendu, aux mêmes dates un an plus tôt. */
export function referenceLabel({ referenceEstimate }: FolieShopPlannedProductView): string | null {
  if (referenceEstimate === null) {
    return null;
  }
  const { from, to, pieces } = referenceEstimate;
  const when = `du ${expectedDayLabel(from)} au ${expectedDayLabel(to)}`;
  return pieces === null
    ? `Ses produits de référence n’ont rien vendu ${when}.`
    : `Ses produits de référence ont vendu ${piecesLabel(pieces)} en moyenne ${when}.`;
}

const PLAN_GAPS: Readonly<Record<FolieShopSalesPlanGap, string>> = {
  product: 'Ce produit n’est plus au catalogue : retirez-le de la saison.',
  target: 'Il manque la quantité visée.',
  size_curve:
    'Il manque la courbe de tailles de sa catégorie : réglez-la pour répartir la quantité.',
  variants: 'Ce produit n’a aucune déclinaison en service : créez-les au catalogue.',
};

/** Ce qui empêche de répartir un produit, et le geste qui le lève. */
export function planGapLabel(gap: FolieShopSalesPlanGap): string {
  return PLAN_GAPS[gap];
}

const FORECAST_GAPS: Readonly<Record<FolieShopForecastGap, string>> = {
  history: 'pas encore de ventes',
  coverage: 'couverture voulue pas réglée',
};

export function forecastGapsLabel(gaps: readonly FolieShopForecastGap[]): string {
  const [first = '', ...rest] = gaps.map((gap) => FORECAST_GAPS[gap]);
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(', ');
}

/** « − 4 en stock − 10 en route − 2 en brouillon », sans ce qui vaut zéro. */
function minusHeld({ available, incoming, drafted }: FolieShopSupplyPosition): string {
  return [
    available > 0 ? `${String(available)} en stock` : '',
    incoming > 0 ? `${String(incoming)} en route` : '',
    drafted > 0 ? `${String(drafted)} en brouillon` : '',
  ]
    .filter((part) => part !== '')
    .map((part) => ` − ${part}`)
    .join('');
}

function permanentWhy(basis: FolieShopPermanentNeedBasis): string {
  const { demand, piecesPerWeek, coverageWeeks, leadDays, seasonality } = basis;
  const horizon =
    leadDays === null
      ? `${weeksLabel(coverageWeeks)} à couvrir, sans le délai du fournisseur`
      : `${String(leadDays)} jours de délai puis ${weeksLabel(coverageWeeks)} à couvrir`;
  const season = seasonality === 1 ? '' : `, saison × ${DECIMAL.format(seasonality)}`;
  const pace = `${velocityLabel(piecesPerWeek)} par semaine sur ${horizon}${season}`;
  return `${String(demand)} à vendre (${pace})${minusHeld(basis)}`;
}

function seasonWhy(basis: FolieShopSeasonNeedBasis): string {
  const sold = basis.sold > 0 ? ` − ${String(basis.sold)} déjà vendues` : '';
  return `${String(basis.planned)} prévues au plan${sold}${minusHeld(basis)}`;
}

/** D'où vient la quantité proposée d'un article. */
export function needWhyLabel({ basis }: FolieShopPurchaseProposalLineView): string {
  if (basis === null) {
    return 'Vient avec un carton';
  }
  return basis.kind === 'permanent' ? permanentWhy(basis) : seasonWhy(basis);
}
