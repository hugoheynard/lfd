/** Ce que l'équipe saisit. Un champ absent garde la valeur en place. */
export interface SeatingNeedInput {
  readonly needsSeatingPlan?: boolean | undefined;
}

/**
 * **Place-t-on les convives à table ?** L'équipe le dit une fois, sur l'événement ou sur
 * l'événement récurrent. Le bloc du plan de table n'en sait rien : décocher n'efface aucun plan.
 */
export interface SeatingNeed {
  readonly needsSeatingPlan: boolean;
}

export const NO_SEATING_NEED: SeatingNeed = { needsSeatingPlan: false };

export function checkedSeatingNeed(
  { needsSeatingPlan }: SeatingNeedInput,
  held: SeatingNeed,
): SeatingNeed {
  return { needsSeatingPlan: needsSeatingPlan ?? held.needsSeatingPlan };
}
