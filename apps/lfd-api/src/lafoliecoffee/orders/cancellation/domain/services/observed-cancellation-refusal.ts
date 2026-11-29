/**
 * **Ce qui refuse une annulation constatée**, en plus des refus de
 * l'annulation (`CancellationBlock`) — et leur phrase, lue par du personnel
 * sans le code sous les yeux : chacune nomme le cas et le geste de sortie
 * (`plan-pointage-avant-facture.md`, §§ 29–30).
 */
export type ObservedClosureBlock =
  /** Un arrêt vivant porte la commande : retirer de la tournée, ou constater l'arrêt. */
  | {
      readonly kind: "live_stop";
      readonly vehicleName: string;
      readonly serviceDay: string;
      readonly departed: boolean;
    }
  /** Un bac de livraison vivant est chargé, ou sa tournée est partie. */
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

/** `AAAA-MM-JJ` → `JJ/MM`, sans fuseau : un jour de tournée n'en a pas. */
function dayShort(day: string): string {
  const [, month = "", dayOfMonth = ""] = day.split("-");
  return `${dayOfMonth}/${month}`;
}

/** La phrase du refus. */
export function observedClosureRefusalOf(block: ObservedClosureBlock): string {
  switch (block.kind) {
    case "live_stop":
      return block.departed
        ? `Cette commande est sur la tournée « ${block.vehicleName} » du ${dayShort(block.serviceDay)}, partie, et son arrêt n'est pas constaté : rien n'a été annulé. Constatez d'abord l'arrêt (Rapportée) dans les Arrêts ouverts, puis recommencez.`
        : `Cette commande est sur la tournée « ${block.vehicleName} » du ${dayShort(block.serviceDay)}, qui n'est pas partie : rien n'a été annulé. Retirez-la de la tournée (« Retirer de la tournée », dans les Tournées ; si son bac est chargé, « Décharger » d'abord, dans le Chargement), puis recommencez.`;
    case "delivery_bin_loaded":
      return "Un bac de livraison de cette commande est chargé dans un véhicule, ou sa tournée est partie : rien n'a été annulé. Déchargez le bac au dépôt (« Décharger », dans le Chargement), puis recommencez ; si la tournée est partie, constatez d'abord l'arrêt (Rapportée) dans les Arrêts ouverts.";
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
