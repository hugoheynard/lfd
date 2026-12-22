import type { FoldBadgeVariant } from 'fold-ng';
import type { ComplianceSeverity, ProductComplianceFinding } from '@lfd/pim-contracts';

import type { ProductStatus } from '../data/models';

/**
 * **Dire les constats de conformité d'une fiche** — le jugement UNIQUE du
 * serveur (rendu par `GET /pim/catalogue/products`, ligne par ligne), mis en mots
 * pour le staff. Rien n'est jugé ici : le front lit, il ne recalcule pas.
 */

/** Le badge d'une fiche qui porte des constats. */
export interface ComplianceBadge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

/** Les constats, rangés par fiche, tels que la liste les rend. Absents = aucun. */
export function findingsByProduct(
  products: readonly {
    readonly id: string;
    readonly complianceWarnings?: readonly ProductComplianceFinding[];
  }[],
): ReadonlyMap<string, readonly ProductComplianceFinding[]> {
  return new Map(products.map((product) => [product.id, product.complianceWarnings ?? []]));
}

/** Le pire constat : un seul bloquant suffit à bloquer. `null` = aucun constat. */
export function worstSeverity(
  findings: readonly ProductComplianceFinding[] | undefined,
): ComplianceSeverity | null {
  if (findings === undefined || findings.length === 0) {
    return null;
  }
  return findings.some((finding) => finding.severity === 'blocking') ? 'blocking' : 'warning';
}

/**
 * Ce que la liste dit d'une fiche jugée. Un bloquant ne veut pas dire la même
 * chose selon le statut : sur un brouillon, il empêche l'activation
 * (« Bloquant ») ; sur une fiche PUBLIÉE, il n'empêche plus rien — elle est déjà
 * en vente, et il faut la corriger (« Non conforme », Hugo le 2026-10-27).
 */
export type ComplianceState = 'non_compliant_live' | 'blocking' | 'warning';

export function complianceStateOf(
  status: ProductStatus,
  findings: readonly ProductComplianceFinding[] | undefined,
): ComplianceState | null {
  const severity = worstSeverity(findings);
  if (severity === 'blocking' && status === 'published') {
    return 'non_compliant_live';
  }
  return severity;
}

const BADGES: Readonly<Record<ComplianceState, ComplianceBadge>> = {
  non_compliant_live: { label: 'Non conforme', variant: 'alert' },
  blocking: { label: 'Bloquant', variant: 'alert' },
  warning: { label: 'À vérifier', variant: 'warning' },
};

export function complianceBadge(state: ComplianceState): ComplianceBadge {
  return BADGES[state];
}

/** Ce qui précède le détail d'une fiche en vente non conforme. */
const LIVE_PREFIX = 'En vente — à corriger : ';

/** Les contextes de vente tels que l'écran les nomme. Les clés sont celles du référentiel. */
const VAT_CONTEXT_LABELS: Readonly<Record<string, string>> = {
  takeaway: 'à emporter',
  eatIn: 'sur place',
  b2b: 'B2B',
};
const VAT_GAP_PREFIX = 'vat:';

/**
 * Ce qu'un manque se dit — codes de `variant-completeness.ts` (référentiel).
 * LA table du back-office : le catalogue publié (`published-catalogue.ts`) la
 * réutilise, une seule orthographe par code. Des noms, lus après « manque : ».
 */
const GAP_LABELS: Readonly<Record<string, string>> = {
  price: 'prix',
  // Plus calculé depuis le 2026-10-27 (`pim/data-model/05-allergenes-gs1-inco.md`) :
  // gardé pour relire les manques publiés avant.
  allergens: 'allergènes',
  pro_price: 'prix pro',
  // Vente au poids sans pas (`vente-au-poids.md`, P1). « pas de saisie » se
  // lisait « aucune saisie » (Hugo, 2026-10-29, devant son gravelax) : le
  // libellé dit désormais ce qu'il faut saisir, et où.
  weight_step: 'palier de poids, en grammes (carte Tarif & TVA)',
  // Plus calculé depuis le lot R3 (2026-10-27, le prix pro est toujours
  // saisi) : gardé pour relire les manques publiés avant.
  pro_price_rule: 'rapport pro',
};

export function gapLabel(gap: string): string {
  if (gap.startsWith(VAT_GAP_PREFIX)) {
    const context = gap.slice(VAT_GAP_PREFIX.length);
    return `taux de TVA ${VAT_CONTEXT_LABELS[context] ?? `« ${context} »`}`;
  }
  return GAP_LABELS[gap] ?? gap;
}

/**
 * Une déclinaison sans déclaration d'allergènes, publiée par précaution
 * (règle B de `pim/data-model/05-allergenes-gs1-inco.md`, 2026-10-27).
 */
const PRECAUTIONARY_TEXT =
  'publiée sans information précise : traces de tous les allergènes du catalogue — ' +
  'déclarez ses allergènes pour lever ce constat.';

/** Le toast d'information qui suit la publication d'une telle fiche — il ne demande rien. */
export const PRECAUTIONARY_NOTICE =
  'Publiée sans information précise : traces de tous les allergènes du catalogue. ' +
  'La fiche reste « À vérifier » tant que ses allergènes ne sont pas déclarés.';

/** La fiche porte-t-elle une déclinaison publiée par précaution ? Lu, jamais jugé ici. */
export function isPrecautionary(
  findings: readonly ProductComplianceFinding[] | undefined,
): boolean {
  return (findings ?? []).some((finding) => finding.code === 'allergens_precautionary');
}

/**
 * Une fiche « les deux » à qui manque UN prix : vendue à l'autre audience
 * seule (`saisir-un-prix.md`, 2026-10-27). La clé est
 * l'audience NON servie.
 */
const MISSING_PRICE_TEXT: Readonly<Record<'pro' | 'public', string>> = {
  pro: 'Prix pro manquant — vendu au public seul. Saisissez-le dans la section « Tarif ».',
  public: 'Prix public manquant — vendu aux pros seuls. Saisissez-le dans la section « Tarif ».',
};

/** Un constat, en une phrase qui dit le cas et le geste de sortie. */
export function findingText(finding: ProductComplianceFinding): string {
  switch (finding.code) {
    case 'all_variants_discontinued':
      return 'Toutes les déclinaisons sont arrêtées : rien ne se vendrait — rouvrez-en une.';
    case 'variant_incomplete':
      return `Déclinaison ${finding.sku} — manque : ${finding.missing.map(gapLabel).join(', ')}.`;
    case 'price_missing_for_audience':
      return `Déclinaison ${finding.sku} — ${MISSING_PRICE_TEXT[finding.audience]}`;
    case 'allergens_precautionary':
      return `Déclinaison ${finding.sku} — ${PRECAUTIONARY_TEXT}`;
  }
}

/** Tous les constats d'une fiche, bloquants d'abord ; préfixés quand elle est en vente. */
export function findingsText(
  findings: readonly ProductComplianceFinding[],
  state: ComplianceState | null = null,
): string {
  const prefix = state === 'non_compliant_live' ? LIVE_PREFIX : '';
  return (
    prefix +
    [...findings]
      .sort((a, b) => Number(b.severity === 'blocking') - Number(a.severity === 'blocking'))
      .map(findingText)
      .join(' ')
  );
}
