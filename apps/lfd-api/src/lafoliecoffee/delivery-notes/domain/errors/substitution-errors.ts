import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus propres au **remplacement d'un article** (`plan-pointage-avant-facture.md`,
 * § 35, partie 7, révisé par le § 36). Ceux de la correction du bon (P6) et
 * du complément (P7) s'y ajoutent tels quels : un remplacement est l'un et
 * l'autre. Lus par la comptabilité dans l'aperçu, puis par le validateur
 * quand une proposition échoue.
 */

/** Pourquoi ce remplacement ne se fait pas. */
export type SubstitutionRefusal =
  | {
      readonly kind: "replaced_not_on_note";
      readonly sku: string;
      readonly onNote: number;
      readonly asked: number;
    }
  | { readonly kind: "same_article"; readonly product: string }
  | {
      readonly kind: "vat_rate_differs";
      readonly replaced: string;
      readonly replacedRate: number;
      readonly replacement: string;
      readonly replacementRate: number;
    }
  | { readonly kind: "no_drop" };

function refusalMessage(reference: string, refusal: SubstitutionRefusal): string {
  switch (refusal.kind) {
    case "replaced_not_on_note":
      return refusal.onNote === 0
        ? `L'article ${refusal.sku} n'est pas sur le bon remis de la commande ${reference} : il n'y a rien à remplacer. Vérifiez l'article, ou proposez « Un article en plus ».`
        : `Le bon remis de la commande ${reference} ne porte que ${String(refusal.onNote)} de l'article ${refusal.sku}, et ${String(refusal.asked)} sont dits remplacés : corrigez la quantité remplacée.`;
    case "same_article":
      return `Le remplaçant est l'article remplacé (${refusal.product}) : ce n'est pas un remplacement. Si moins est parti, proposez « Corriger le livré ».`;
    case "vat_rate_differs":
      return `${refusal.replacement} (TVA ${String(refusal.replacementRate)} %) n'a pas le taux de ${refusal.replaced} (TVA ${String(refusal.replacedRate)} %) : un remplacement entre deux taux n'est pas pris en charge. Proposez « Corriger le livré » puis « Un article en plus ».`;
    case "no_drop":
      return `Retirer l'article remplacé ne baisse pas le bon de la commande ${reference} : il n'y a rien à quoi ramener le remplaçant. Proposez « Un article en plus ».`;
  }
}

/** Ce remplacement ne se fait pas — le cas est dans le code et la phrase. */
export class SubstitutionRefusedError extends BusinessError {
  constructor(reference: string, refusal: SubstitutionRefusal) {
    super(`delivery_notes.substitution.${refusal.kind}`, refusalMessage(reference, refusal));
  }
}

/**
 * Le bon, le prix ou la commande ont changé entre la proposition et la
 * validation : ce que l'auteur a vu n'est plus vrai. Rien n'a été écrit.
 */
export class SubstitutionSeenChangedError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery_notes.substitution.seen_changed",
      `Le bon, le prix ou la commande ${reference} ont changé depuis la proposition : rien n'a été écrit. Proposez de nouveau.`,
    );
  }
}
