import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus propres à **« Revoir le bon remis »**
 * (`plan-revoir-le-bon-remis.md`, §§ 2.6 et 2.7). Ceux du livré corrigé, du
 * remplacement et du complément s'y ajoutent tels quels : la revue est les
 * trois à la fois.
 */

/**
 * **Le verrou du prix d'origine** (§ 2.7) : un bon qui porte un remplacement
 * facturé au prix commandé a une base figée — le complément déjà écrit garde
 * une remise calculée sur elle. Le livré et un nouveau remplacement sont
 * refusés ; un article en plus, qui entre par un complément neuf, ne l'est
 * pas.
 */
export class OriginalPriceLockedError extends BusinessError {
  constructor() {
    super(
      "delivery_notes.original_price_locked",
      "Ce bon porte un remplacement facturé au prix commandé : sa base ne bouge plus. " +
        "Seuls des articles en plus peuvent encore s'ajouter.",
    );
  }
}

/** Pourquoi la saisie d'une revue ne tient pas, avant tout calcul. */
export type DeliveredReviewInputProblem =
  | { readonly kind: "nothing_to_review" }
  | { readonly kind: "pricing_missing" }
  | { readonly kind: "pricing_without_replacement" }
  | { readonly kind: "offered_not_yet" }
  | { readonly kind: "kept_as_ordered"; readonly sku: string }
  | { readonly kind: "corrected_twice"; readonly sku: string }
  | { readonly kind: "extra_twice"; readonly sku: string }
  | { readonly kind: "extra_on_altered"; readonly sku: string }
  | { readonly kind: "extra_is_replacement"; readonly sku: string }
  | { readonly kind: "nothing_missing"; readonly sku: string }
  | {
      readonly kind: "too_many_replaced";
      readonly sku: string;
      readonly said: number;
      readonly missing: number;
    }
  | { readonly kind: "kept_quantity_missing"; readonly sku: string }
  | { readonly kind: "gesture_twice"; readonly sku: string }
  | { readonly kind: "gesture_on_extra"; readonly sku: string }
  | { readonly kind: "gesture_not_on_note"; readonly sku: string }
  | { readonly kind: "gesture_value_mismatch"; readonly sku: string }
  | { readonly kind: "gesture_reason_missing"; readonly sku: string }
  | {
      readonly kind: "gesture_more_than_delivered";
      readonly sku: string;
      readonly said: number;
      readonly delivered: number;
    };

function problemMessage(reference: string, problem: DeliveredReviewInputProblem): string {
  switch (problem.kind) {
    case "nothing_to_review":
      return `La revue du bon de la commande ${reference} ne dit aucun écart : ajustez un livré, un remplacement ou un article en plus avant de l'appliquer.`;
    case "pricing_missing":
      return `La revue du bon de la commande ${reference} porte un remplacement : choisissez le prix des remplaçants (au prix d'origine, ou au prix du remplaçant).`;
    case "pricing_without_replacement":
      return `La revue du bon de la commande ${reference} dit un prix de remplaçant sans aucun remplacement : retirez le prix, ou ajoutez le remplacement.`;
    case "offered_not_yet":
      return `La revue du bon de la commande ${reference} offre un remplaçant directement : choisissez le prix du remplaçant, puis faites un geste commercial « offert » sur la ligne.`;
    case "kept_as_ordered":
      return `L'article d'origine (${problem.sku}) est laissé au client : il reste facturé, et rien n'est perdu à compenser. Choisissez le prix du remplaçant.`;
    case "corrected_twice":
      return `L'article ${problem.sku} est corrigé sur deux lignes de la revue de la commande ${reference} : gardez une seule ligne, avec le livré réel.`;
    case "extra_twice":
      return `L'article ${problem.sku} est en plus sur deux lignes de la revue de la commande ${reference} : additionnez les quantités sur une seule ligne.`;
    case "extra_on_altered":
      return `L'article ${problem.sku} est à la fois corrigé (ou remplacé) et en plus dans la revue de la commande ${reference} : dites son livré réel sur sa ligne plutôt qu'un article en plus.`;
    case "extra_is_replacement":
      return `L'article ${problem.sku} est à la fois un remplaçant et un article en plus dans la revue de la commande ${reference} : additionnez les quantités sur la ligne du remplaçant.`;
    case "nothing_missing":
      return `Indiquez combien de ${problem.sku} sont partis : au moins un manque pour qu'il y ait remplacement (commande ${reference}).`;
    case "too_many_replaced":
      return `${String(problem.missing)} ${problem.sku} manquent (commande ${reference}) : on ne peut en remplacer que ${String(problem.missing)} au plus, pas ${String(problem.said)}. Le reste des manquants est simplement non livré.`;
    case "kept_quantity_missing":
      return `L'article d'origine ${problem.sku} est dit laissé au client, mais aucun n'est parti (commande ${reference}) : indiquez combien sont partis, ou reprenez l'article au lieu de le laisser.`;
    case "gesture_twice":
      return `L'article ${problem.sku} porte deux gestes commerciaux dans la revue de la commande ${reference} : gardez-en un seul, pour toute la quantité.`;
    case "gesture_on_extra":
      return `L'article ${problem.sku} est un article en plus dans la revue de la commande ${reference} : un geste commercial se fait sur une ligne du bon remis, pas sur un article ajouté.`;
    case "gesture_not_on_note":
      return `L'article ${problem.sku} n'est pas sur le bon remis de la commande ${reference} : un geste commercial se fait sur une ligne partie.`;
    case "gesture_value_mismatch":
      return `Le geste commercial sur ${problem.sku} (commande ${reference}) ne dit pas sa valeur comme il faut : un pourcentage ou un prix par article demande un montant, « offert » n'en porte aucun.`;
    case "gesture_reason_missing":
      return `Le geste commercial sur ${problem.sku} (commande ${reference}) a le motif « Autre » sans texte : précisez le motif.`;
    case "gesture_more_than_delivered":
      return `${String(problem.delivered)} ${problem.sku} restent partis sur le bon de la commande ${reference} après la revue : le geste commercial porte au plus sur ${String(problem.delivered)}, pas ${String(problem.said)}. Réduisez le nombre d'articles.`;
  }
}

/** La saisie de la revue se contredit : le cas est dans le code et la phrase. */
export class DeliveredReviewInputInvalidError extends DomainError {
  constructor(reference: string, problem: DeliveredReviewInputProblem) {
    super(`delivery_notes.delivered_review.${problem.kind}`, problemMessage(reference, problem));
  }
}

/** Le bon, le prix ou la commande ont changé depuis l'aperçu : rien n'a été écrit. */
export class DeliveredReviewSeenChangedError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery_notes.delivered_review.seen_changed",
      `Le bon remis, un prix ou la commande ${reference} ont changé depuis l'aperçu : rien n'a été écrit. Rouvrez la revue pour voir le bon tel qu'il est.`,
    );
  }
}

/** Des remplacements sans le bon corrigé ou sans complément : l'appelant a mal composé la revue. */
export class DeliveredReviewCompositionError extends TechnicalError {
  constructor(reference: string) {
    super(
      "delivery_notes.delivered_review.composition",
      `La revue du bon de la commande ${reference} porte des remplacements sans bon corrigé ou sans complément : rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/**
 * Un remplaçant ou un article en plus que le complément composé ne porte pas :
 * l'aperçu ne chiffre pas une ligne qu'il ne trouve pas, plutôt que de lui
 * inventer un prix.
 */
export class DeliveredReviewUnpricedLineError extends TechnicalError {
  constructor(reference: string, sku: string) {
    super(
      "delivery_notes.delivered_review.unpriced_line",
      `L'aperçu de la revue du bon de la commande ${reference} ne trouve pas le prix de l'article ${sku} dans le complément : rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/**
 * **Un geste commercial sur une commande offerte ou interne**
 * (`plan-geste-commercial.md`, § 3) : rien n'y est facturé, il n'y a rien à
 * réduire.
 */
export class GestureOnOfferedOrderError extends BusinessError {
  constructor(reference: string, regime: string) {
    super(
      "delivery_notes.delivered_review.gesture_on_offered_order",
      `La commande ${reference} est ${regime} : rien n'y est facturé, il n'y a rien à réduire. Retirez le geste commercial.`,
    );
  }
}
