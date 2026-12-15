import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Pourquoi un geste commercial ne peut pas être posé sur ce livré. */
export type DepartingGestureProblem =
  | { readonly kind: "rank_invalid"; readonly sku: string }
  | { readonly kind: "quantity_invalid"; readonly sku: string }
  | { readonly kind: "value_mismatch"; readonly sku: string }
  | { readonly kind: "price_not_lower"; readonly sku: string }
  | { readonly kind: "reason_missing"; readonly sku: string }
  | { readonly kind: "too_many"; readonly sku: string; readonly max: number }
  | { readonly kind: "said_twice"; readonly sku: string };

function problemMessage(reference: string, problem: DepartingGestureProblem): string {
  const on = `Le geste commercial sur « ${problem.sku} » (commande ${reference})`;
  switch (problem.kind) {
    case "rank_invalid":
      return `${on} n'a pas un rang à lui : chaque geste du bon porte le sien, à partir de 1. Refaites la saisie.`;
    case "quantity_invalid":
      return `${on} doit porter sur au moins un article, en nombre entier.`;
    case "value_mismatch":
      return `${on} ne dit pas sa valeur comme il faut : un pourcentage ou un prix par article demande un montant, « offert » n'en porte aucun et vaut zéro.`;
    case "price_not_lower":
      return `${on} ne baisse pas le prix de la commande : choisissez un prix plus bas, ou retirez le geste.`;
    case "reason_missing":
      return `${on} n'a pas de motif : choisissez-en un, et précisez-le pour « Autre ».`;
    case "too_many":
      return `« ${problem.sku} » porte plus de ${String(problem.max)} gestes commerciaux sur la commande ${reference} : regroupez-les.`;
    case "said_twice":
      return `« ${problem.sku} » porte deux fois le même geste commercial sur la commande ${reference} (même forme, même valeur, même motif) : additionnez-les.`;
  }
}

/** Un geste commercial mal formé, ou dit deux fois : rien n'est écrit. */
export class DepartingGestureInvalidError extends DomainError {
  constructor(reference: string, problem: DepartingGestureProblem) {
    super(`delivery_notes.gesture.${problem.kind}`, problemMessage(reference, problem));
  }
}

/** Un livré ramené sous la somme des gestes commerciaux que son bon porte. */
export class DeliveredBelowGesturesError extends BusinessError {
  constructor(
    reference: string,
    said: {
      readonly article: string;
      /** Le livré et les gestes, dans l'unité de l'article, en toutes lettres. */
      readonly delivered: string;
      readonly gestured: string;
    },
  ) {
    super(
      "delivery_notes.gesture.delivered_below",
      `${said.gestured} × ${said.article} portent un geste commercial sur le bon de la commande ${reference} : ` +
        `le livré ne peut pas descendre à ${said.delivered}. Gardez au moins ${said.gestured}, ou réduisez d'abord le geste.`,
    );
  }
}

/** Une commande dont les prix sont composés taxe comprise ne porte pas de geste sur son bon. */
export class GestureOnTaxIncludedOrderError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery_notes.gesture.tax_included_order",
      `Les prix de la commande ${reference} sont composés taxe comprise : un geste commercial ne se pose pas sur son bon. Voyez avec la comptabilité.`,
    );
  }
}

/** Un article dont une partie est déjà sur un complément « geste commercial ». */
export class DeliveredOnGestureSupplementError extends BusinessError {
  constructor(
    reference: string,
    said: {
      readonly article: string;
      /** « 50 » ou « 1,2 kg » : ce que les compléments portent. */
      readonly onSupplements: string;
      /** « ORD-788 », ou plusieurs numéros. */
      readonly supplements: string;
      /** Le plus grand livré que la commande admet encore. */
      readonly max: string;
    },
  ) {
    super(
      "delivery_notes.correction.on_gesture_supplement",
      `${said.onSupplements} × ${said.article} sont déjà sur ${said.supplements}, en geste commercial : ` +
        `les remettre sur la commande ${reference} les facturerait deux fois. Le livré de cet article y est de ${said.max} au plus.`,
    );
  }
}
