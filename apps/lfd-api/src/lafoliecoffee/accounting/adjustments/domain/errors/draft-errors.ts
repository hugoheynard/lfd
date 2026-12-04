import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Les refus du brouillon d'un rattrapage à articles** — le remplacement,
 * le livré corrigé, le complément (`le-pointage-et-les-rattrapages.md`).
 * Chaque phrase dit le cas et le geste de sortie : elle s'affiche dans la
 * fenêtre du geste, quel qu'il soit.
 */

/**
 * Une saisie différente envoyée sur une révision qui n'est plus la dernière
 * — ou un brouillon proposé, abandonné ou ouvert entre-temps par un autre
 * poste. Jamais écrasée en silence.
 */
export class DraftChangedConcurrentlyError extends BusinessError {
  constructor() {
    super(
      "accounting.draft.changed_concurrently",
      "Un collègue a modifié ce brouillon : il est rechargé. Vérifiez les lignes avant de continuer.",
    );
  }
}

/** Le brouillon nommé par la proposition n'est plus ouvert, ou n'est pas celui de la commande. */
export class DraftNotOpenError extends BusinessError {
  constructor() {
    super(
      "accounting.draft.not_open",
      "Ce brouillon a déjà été proposé ou abandonné : rechargez la fenêtre pour repartir de l'état actuel.",
    );
  }
}

/** Un brouillon sur une commande sans bon remis : il n'y a rien à rattraper. */
export class DraftWithoutHandedOverNoteError extends BusinessError {
  constructor() {
    super(
      "accounting.draft.no_handed_over_note",
      "Cette commande n'a pas de bon de livraison remis : un rattrapage ne s'y saisit qu'une fois la commande remise.",
    );
  }
}

/** Un brouillon sur une commande déjà facturée, relevée ou prélevée. */
export class DraftOnEngagedOrderError extends BusinessError {
  constructor() {
    super(
      "accounting.draft.order_engaged",
      "Cette commande est déjà facturée ou engagée : ce rattrapage n'y est plus possible, le brouillon n'est pas enregistré.",
    );
  }
}

/**
 * La proposition nomme le brouillon d'un autre geste : proposer une
 * correction depuis le brouillon d'un complément mettrait l'une à la place de
 * l'autre. Rien n'est proposé.
 */
export class DraftOfAnotherGestureError extends BusinessError {
  constructor() {
    super(
      "accounting.draft.other_gesture",
      "Ce brouillon est celui d'un autre geste : rouvrez la fenêtre du geste.",
    );
  }
}
