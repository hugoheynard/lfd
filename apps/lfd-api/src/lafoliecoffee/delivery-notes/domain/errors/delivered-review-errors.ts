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
  | { readonly kind: "extra_is_replacement"; readonly sku: string };

function problemMessage(reference: string, problem: DeliveredReviewInputProblem): string {
  switch (problem.kind) {
    case "nothing_to_review":
      return `La revue du bon de la commande ${reference} ne dit aucun écart : ajustez un livré, un remplacement ou un article en plus avant de l'appliquer.`;
    case "pricing_missing":
      return `La revue du bon de la commande ${reference} porte un remplacement : choisissez le prix des remplaçants (au prix d'origine, ou au prix du remplaçant).`;
    case "pricing_without_replacement":
      return `La revue du bon de la commande ${reference} dit un prix de remplaçant sans aucun remplacement : retirez le prix, ou ajoutez le remplacement.`;
    case "offered_not_yet":
      return `La revue du bon de la commande ${reference} offre un remplaçant : le geste commercial qui l'offrirait n'est pas encore en service. Choisissez le prix du remplaçant ; un geste commercial pourra s'ajouter quand il viendra.`;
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
