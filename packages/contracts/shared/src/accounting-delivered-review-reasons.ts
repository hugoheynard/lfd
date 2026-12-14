/**
 * Les motifs du geste composé, dans l'ordre de leurs groupes ; ceux de qualité
 * sont distincts pour un suivi par article. `other` exige un texte.
 * 🔴 Valeurs écrites en base (CHECK de la proposition, de la trace, de la
 * correction et du lien du complément).
 */
export const DELIVERED_REVIEW_REASON_CODES = [
  "quality_rejected_before_departure",
  "quality_refused_at_delivery",
  "damaged_in_transit",
  "incomplete_batch",
  "shortfall_not_declared",
  "preparation_error",
  "substitution_not_declared",
  "surplus_not_declared",
  "other",
] as const;
export type DeliveredReviewReasonCode = (typeof DELIVERED_REVIEW_REASON_CODES)[number];

/** Les libellés des motifs : la trace, la correction, le lien et la cloche les écrivent. */
export const DELIVERED_REVIEW_REASON_LABELS: Readonly<Record<DeliveredReviewReasonCode, string>> = {
  quality_rejected_before_departure: "Qualité non conforme, retiré avant départ",
  quality_refused_at_delivery: "Refusé par le client à la livraison (qualité)",
  damaged_in_transit: "Abîmé pendant le transport",
  incomplete_batch: "Fournée incomplète",
  shortfall_not_declared: "Manque non déclaré au départ",
  preparation_error: "Erreur de préparation",
  substitution_not_declared: "Article remplacé non saisi",
  surplus_not_declared: "Article en plus non saisi",
  other: "Autre",
};

/** Les groupes de la liste des motifs (`<optgroup>`), dans l'ordre de l'écran. */
export const DELIVERED_REVIEW_REASON_GROUPS = [
  "quality",
  "production",
  "preparation",
  "entry",
  "other",
] as const;
export type DeliveredReviewReasonGroup = (typeof DELIVERED_REVIEW_REASON_GROUPS)[number];

export const DELIVERED_REVIEW_REASON_GROUP_LABELS: Readonly<
  Record<DeliveredReviewReasonGroup, string>
> = {
  quality: "Qualité",
  production: "Production",
  preparation: "Préparation",
  entry: "Saisie",
  other: "Autre",
};

/** Le groupe de chaque motif. */
export const DELIVERED_REVIEW_REASON_GROUP_OF: Readonly<
  Record<DeliveredReviewReasonCode, DeliveredReviewReasonGroup>
> = {
  quality_rejected_before_departure: "quality",
  quality_refused_at_delivery: "quality",
  damaged_in_transit: "quality",
  incomplete_batch: "production",
  shortfall_not_declared: "preparation",
  preparation_error: "preparation",
  substitution_not_declared: "entry",
  surplus_not_declared: "entry",
  other: "other",
};
