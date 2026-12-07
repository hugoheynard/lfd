/**
 * **Ce qui refuse une annulation constatée**, en plus des refus de
 * l'annulation (`CancellationBlock`) — et leur phrase, lue par du personnel
 * sans le code sous les yeux : chacune nomme le cas et le geste de sortie
 * (`le-pointage-et-les-rattrapages.md`).
 */
export type ObservedClosureBlock =
  /**
   * Un bac de livraison vivant est chargé sur une tournée du jour ou à venir,
   * pas partie : la livraison n'y touche pas (il est peut-être dans le camion).
   */
  | { readonly kind: "delivery_bin_loaded" }
  /** La feuille a été colisée par l'ancien poste. */
  | { readonly kind: "counted_sheet" }
  | { readonly kind: "duplicate_of_itself" }
  | { readonly kind: "duplicate_kept_unknown" }
  | { readonly kind: "duplicate_kept_cancelled" }
  | { readonly kind: "duplicate_kept_draft" }
  | { readonly kind: "duplicate_other_payer" }
  /** La commande gardée est déjà constatée doublon de celle-ci. */
  | { readonly kind: "duplicate_crossed" };

/** La phrase du refus. */
export function observedClosureRefusalOf(block: ObservedClosureBlock): string {
  switch (block.kind) {
    case "delivery_bin_loaded":
      return "Un bac de livraison de cette commande est chargé sur une tournée du jour ou à venir, qui n'est pas partie : il est peut-être dans le véhicule, rien n'a été annulé. Vérifiez le véhicule, déchargez le bac (« Décharger », dans le Chargement) et retirez la commande de la tournée (« Retirer de la tournée », dans les Tournées), puis recommencez.";
    case "counted_sheet":
      return "Cette commande a été colisée par l'ancien poste : constatez-la à la main avec la Supervision. Rien n'a été annulé.";
    case "duplicate_of_itself":
      return "Une commande ne peut pas être le doublon d'elle-même : choisissez la commande que l'on garde.";
    case "duplicate_kept_unknown":
      return "La commande gardée est introuvable : vérifiez son numéro, puis recommencez. Rien n'a été annulé.";
    case "duplicate_kept_cancelled":
      return "La commande gardée est annulée : une commande annulée ne garde rien. Choisissez la commande qui part, ou constatez une autre cause.";
    case "duplicate_kept_draft":
      return "La commande gardée est un brouillon : elle n'a jamais été passée et ne partira pas. Choisissez la commande qui part, ou constatez une autre cause. Rien n'a été annulé.";
    case "duplicate_other_payer":
      return "La commande gardée n'a pas le même payeur : deux commandes de payeurs différents ne sont pas un doublon. Rien n'a été annulé.";
    case "duplicate_crossed":
      return "La commande gardée est déjà constatée doublon de celle-ci : les deux ne peuvent pas s'annuler l'une l'autre. Rien n'a été annulé.";
  }
}
