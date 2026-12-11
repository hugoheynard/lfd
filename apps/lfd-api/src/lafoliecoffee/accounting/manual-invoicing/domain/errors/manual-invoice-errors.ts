import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du **calcul de la facture libre** (`plan-facture-libre.md`,
 * § 2.9). Lus par la comptabilité sans le code sous les yeux : chacun nomme
 * la ligne, le groupe, le taux ou le frais en cause, et le geste de sortie.
 */

/** Une saisie mal formée : intitulé vide, quantité ou prix impossible, montant non entier. */
export class InvalidManualInvoiceError extends DomainError {
  constructor(subject: string, reason: string) {
    super(
      "accounting.manual_invoice.invalid",
      `La facture libre ne peut pas être calculée (${subject}) : ${reason}`,
    );
  }
}

/** Une remise ou un montant saisi à zéro ou en négatif (`ManualAmount`). */
export class InvalidManualAmountError extends DomainError {
  constructor(reason: string) {
    super(
      "accounting.manual_invoice.invalid_amount",
      `Remise ou montant refusé : ${reason}. Saisir une valeur strictement positive, ou retirer la remise.`,
    );
  }
}

/** Une facture libre sans aucune ligne. */
export class ManualInvoiceWithoutLinesError extends DomainError {
  constructor() {
    super(
      "accounting.manual_invoice.no_line",
      "La facture libre n'a aucune ligne : ajouter au moins une ligne avant de calculer.",
    );
  }
}

/** La remise d'une ligne la rendrait nulle ou négative. */
export class ManualLineDiscountTooLargeError extends BusinessError {
  constructor(readonly line: string) {
    super(
      "accounting.manual_invoice.line_discount_too_large",
      `La remise de la ${line} la rend nulle ou négative : réduire la remise, ou retirer la ligne.`,
    );
  }
}

/** La remise d'un groupe le rendrait nul ou négatif, ou viderait une de ses lignes. */
export class ManualGroupDiscountTooLargeError extends BusinessError {
  constructor(
    readonly heading: string,
    readonly line: string | null,
  ) {
    super(
      "accounting.manual_invoice.group_discount_too_large",
      line === null
        ? `La remise du groupe « ${heading} » le rend nul ou négatif : réduire la remise du groupe.`
        : `La remise du groupe « ${heading} » rend nulle ou négative sa ${line} : réduire la remise du groupe, ou sortir cette ligne du groupe.`,
    );
  }
}

/** La remise globale rendrait la base d'un taux nulle ou négative. */
export class ManualDocumentDiscountTooLargeError extends BusinessError {
  constructor(readonly vatRate: number) {
    super(
      "accounting.manual_invoice.document_discount_too_large",
      `La remise sur la facture rend nulle ou négative la base au taux de ${String(vatRate).replace(".", ",")} % : réduire la remise globale.`,
    );
  }
}

/** Un frais au prorata sans marchandise à suivre : aucune assiette. */
export class ProratedChargeWithoutBaseError extends BusinessError {
  constructor(readonly charge: string) {
    super(
      "accounting.manual_invoice.prorated_charge_without_base",
      `« ${charge} » est au prorata, mais la facture n'a aucune marchandise à facturer : choisir un taux de TVA pour ce frais.`,
    );
  }
}

/** Une remise qui vaut 0 € une fois arrondie : elle ne remiserait rien, en silence. */
export class ManualDiscountRoundsToZeroError extends BusinessError {
  constructor(
    readonly discount: string,
    readonly target: string,
  ) {
    super(
      "accounting.manual_invoice.discount_rounds_to_zero",
      `La remise de ${discount} ${target} vaut 0 € une fois arrondie : saisir un montant ou un pourcentage plus fort.`,
    );
  }
}
