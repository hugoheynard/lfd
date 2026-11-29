import type { CustomerCancellationStage } from "@lfd/contracts";

/**
 * **Jusqu'où l'annulation peut aller pour cette commande** (plan
 * `documentation/commandes/annulation/plan-a1-retirer-une-commande-inscrite.md`,
 * décision C7 § 4) : avant l'inscription au compte à produire, ou — commande
 * personnelle, réglage `ready` — jusqu'à ce que le colisage l'ait fermée.
 *
 * Calculée UNE fois par le noyau `OrderCancellation`, pour tout acteur : le
 * staff suit la limite du particulier (décision 6 de C7), et un pro n'est
 * jamais concerné.
 *
 * `observed` — l'annulation CONSTATÉE (`plan-pointage-avant-facture.md`,
 * §§ 29–30) : une commande qui ne partira jamais, jusqu'à « prête » comprise,
 * colisée ou non, livraison comprise. Jamais calculée par la porte des
 * réglages : seul le geste constaté la pose ({@link OBSERVED}).
 */
export interface CancellationAllowance {
  readonly allowance: "before_inscription" | "before_packing" | "observed";
}

/** La règle d'avant A1, et celle de toute commande de société. */
export const BEFORE_INSCRIPTION: CancellationAllowance = { allowance: "before_inscription" };

/** L'autorisation de l'annulation constatée — posée par son seul geste. */
export const OBSERVED: CancellationAllowance = { allowance: "observed" };

/** `before_packing` si la commande est personnelle ET que le réglage dit `ready`. */
export function cancellationAllowanceOf(
  companyId: string | null,
  stage: CustomerCancellationStage,
): CancellationAllowance {
  if (companyId === null && stage === "ready") {
    return { allowance: "before_packing" };
  }
  return BEFORE_INSCRIPTION;
}

/**
 * L'étape que l'autorisation applique, telle que le fait `order.cancelled` la
 * dit (`stageApplied`, lot A1.3) : `before_packing` va jusqu'à « prête », et
 * `observed` aussi — aucune valeur neuve n'est écrite au fait, c'est
 * `observedCause` qui distingue une annulation constatée.
 */
export function stageOfAllowance(allowance: CancellationAllowance): CustomerCancellationStage {
  switch (allowance.allowance) {
    case "before_inscription":
      return "production_plan";
    case "before_packing":
    case "observed":
      return "ready";
  }
}
