import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus propres au **remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36). Ceux de la correction du bon (P6) et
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
      /** Le nombre de lignes qui citent cet article : au-delà d'une, la saisie est refusée. */
      readonly cited: number;
    }
  | { readonly kind: "same_article"; readonly product: string }
  | { readonly kind: "replacement_twice"; readonly product: string }
  | { readonly kind: "mixed_vat_rates"; readonly rates: readonly number[] }
  | {
      readonly kind: "vat_rate_differs";
      readonly replaced: string;
      readonly replacedRate: number;
      readonly replacement: string;
      readonly replacementRate: number;
    }
  | { readonly kind: "no_drop" }
  | { readonly kind: "other_rate_moves"; readonly replacedRate: number; readonly rate: number }
  | { readonly kind: "no_target" }
  | { readonly kind: "without_company" }
  | { readonly kind: "discounts_unsplit" }
  /** Une pièce offerte par une offre cadeau, remplacée par un article au poids. */
  | {
      readonly kind: "offered_by_weight";
      readonly replaced: string;
      readonly replacement: string;
    };

/** Le geste de sortie d'un refus « au prix d'origine ». */
const OTHER_PRICING = "Proposez « au prix de l'article de remplacement ».";

function refusalMessage(reference: string, refusal: SubstitutionRefusal): string {
  switch (refusal.kind) {
    case "other_rate_moves":
      return `Retirer l'article remplacé change aussi ce que la commande ${reference} facture à la TVA ${String(refusal.rate)} % (une remise, un port ou un bon répartis sur plusieurs taux) : le remplaçant, à ${String(refusal.replacedRate)} %, ne peut pas garder la facture au prix d'origine. ${OTHER_PRICING}`;
    case "no_target":
      return `Retirer l'article remplacé ne baisse pas ce que la facture compte pour la commande ${reference} (une remise à seuil perdue, un port au même taux) : il n'y a pas de prix d'origine à rendre au remplaçant. ${OTHER_PRICING}`;
    case "without_company":
      return `La commande ${reference} n'est pas rattachée à une société : sa TVA se calcule sur le TTC, et le prix d'origine ne se tient pas exactement. ${OTHER_PRICING}`;
    case "discounts_unsplit":
      return `Les remises du bon de la commande ${reference} ne sont pas réparties par taux : on ne peut pas garantir que la facture reste la même au prix d'origine. ${OTHER_PRICING}`;
    case "offered_by_weight":
      return `« ${refusal.replaced} » était offert à la pièce sur la commande ${reference} : un article au poids (« ${refusal.replacement} ») ne peut pas le remplacer, sa part offerte ne se compterait pas. Choisissez un remplaçant vendu à la pièce, ou proposez « Corriger le livré ».`;
    case "replaced_not_on_note":
      if (refusal.cited > 1) {
        return `L'article ${refusal.sku} est remplacé sur ${String(refusal.cited)} lignes du remplacement de la commande ${reference} : gardez une seule ligne pour cet article, avec la quantité remplacée en tout.`;
      }
      return refusal.onNote === 0
        ? `L'article ${refusal.sku} n'est pas sur le bon remis de la commande ${reference} : il n'y a rien à remplacer. Vérifiez l'article, ou proposez « Un article en plus ».`
        : `Le bon remis de la commande ${reference} ne porte que ${String(refusal.onNote)} de l'article ${refusal.sku}, et ${String(refusal.asked)} sont dits remplacés : corrigez la quantité remplacée.`;
    case "same_article":
      return `Le remplaçant est l'article remplacé (${refusal.product}) : ce n'est pas un remplacement. Si moins est parti, proposez « Corriger le livré ».`;
    case "vat_rate_differs":
      return `${refusal.replacement} (TVA ${String(refusal.replacementRate)} %) n'a pas le taux de ${refusal.replaced} (TVA ${String(refusal.replacedRate)} %) : un remplacement entre deux taux n'est pas pris en charge. Proposez « Corriger le livré » puis « Un article en plus ».`;
    case "replacement_twice":
      return `${refusal.product} est déjà le remplaçant d'une autre ligne du remplacement de la commande ${reference} : additionnez les quantités sur une seule ligne.`;
    case "mixed_vat_rates":
      return `Au prix d'origine, un remplacement ne mêle pas deux taux de TVA (${refusal.rates.map((rate) => `${String(rate)} %`).join(", ")}) sur la commande ${reference} : faites un geste par taux, ou choisissez « au prix de l'article de remplacement ».`;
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

/**
 * Le complément « au prix d'origine » dépasse la base que le bon perd : la
 * remise de plafond n'a pas tout ramené (un port, un bon de fidélité sur le
 * complément). Rien n'est écrit ; c'est une panne de la composition, pas un
 * refus de l'équipe.
 */
export class SubstitutionTargetMissedError extends TechnicalError {
  constructor(reference: string, totalHtCents: number, targetCents: number) {
    super(
      "delivery_notes.substitution.target_missed",
      `Le complément du remplacement de la commande ${reference} coûterait ${String(totalHtCents)} c HT pour une base perdue de ${String(targetCents)} c : rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/** Un bon remis sans en-tête : le juge du livré le refuse avant, l'atteindre est une panne. */
export class SubstitutionNoteTermsMissingError extends TechnicalError {
  constructor(reference: string) {
    super(
      "delivery_notes.substitution.note_terms_missing",
      `Le bon remis de la commande ${reference} n'a pas d'en-tête de montants : sa facture ne se recalcule pas, rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/** Un remplacement sans ligne : la saisie en exige une, l'atteindre est une panne. */
export class SubstitutionWithoutLinesError extends TechnicalError {
  constructor(reference: string) {
    super(
      "delivery_notes.substitution.without_lines",
      `Le remplacement de la commande ${reference} ne porte aucune ligne : rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/** Les articles jugés ne suivent plus l'ordre de la saisie : les paires du lien seraient fausses. */
export class SubstitutionPairsMisalignedError extends TechnicalError {
  constructor(sku: string) {
    super(
      "delivery_notes.substitution.pairs_misaligned",
      `Le remplacement de l'article ${sku} ne retrouve pas sa ligne dans la saisie : rien n'a été écrit. ` +
        "Signalez ce cas à l'équipe technique.",
    );
  }
}

/**
 * Une pièce offerte est remplacée, et la commande d'origine ne dit pas sous quelle offre,
 * ou en dit plusieurs : une commande n'a qu'un cadeau, l'atteindre est une panne.
 */
export class OfferedReplacementUnattachedError extends TechnicalError {
  constructor(reference: string) {
    super(
      "delivery_notes.substitution.offered_unattached",
      `Le remplacement d'un article offert sur la commande ${reference} ne retrouve pas son offre cadeau : rien n'a été écrit. Signalez ce cas à l'équipe technique.`,
    );
  }
}
