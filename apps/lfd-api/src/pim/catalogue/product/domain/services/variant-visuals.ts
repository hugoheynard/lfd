import type { ProductMediaRecord } from "../ports/editorial-reader.js";

/**
 * Les usages qu'une déclinaison peut porter en propre : ceux que la boutique
 * montre. Les autres (galerie, ambiance, impression) restent à la fiche.
 */
export const VARIANT_MEDIA_ROLES = ["hero", "thumbnail"] as const;

export type VariantMediaRole = (typeof VARIANT_MEDIA_ROLES)[number];

/** Les photos propres d'une déclinaison ; `null` = elle suit la fiche pour cet usage. */
export type OwnVisuals = Readonly<Record<VariantMediaRole, ProductMediaRecord | null>>;

/** Elle suit la fiche pour les deux usages. */
export const NO_OWN_VISUALS: OwnVisuals = { hero: null, thumbnail: null };

/**
 * **Les visuels tels qu'une déclinaison les voit** : ceux de la fiche, où sa
 * propre ouverture et sa propre vignette remplacent celles de la fiche, usage
 * par usage (décidé par Hugo le 2026-12-30).
 *
 * Le seul endroit où ce repli s'écrit. Les deux faits qui posent les photos en
 * boutique, le détachement et l'ancre passent par ici : deux versions feraient
 * écraser l'une par l'autre. Sans photo propre, la liste reçue est rendue telle
 * quelle.
 */
export function visualsSeenByVariant(
  media: readonly ProductMediaRecord[],
  own: OwnVisuals | undefined,
): readonly ProductMediaRecord[] {
  if (own === undefined) {
    return media;
  }
  return VARIANT_MEDIA_ROLES.reduce<readonly ProductMediaRecord[]>((seen, role) => {
    const mine = own[role];
    if (mine === null) {
      return seen;
    }
    return seen.some((record) => record.role === role)
      ? seen.map((record) => (record.role === role ? mine : record))
      : [...seen, mine];
  }, media);
}
