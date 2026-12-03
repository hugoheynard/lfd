import { InvalidLegalEntityError } from "../errors/issuer-errors.js";
import { InvoicePrefixIsFrozenError } from "../../../invoice/domain/errors/invoice-errors.js";
import {
  InvoicePaymentTerms,
  type InvoicePaymentTermsInput,
} from "../value-objects/invoice-payment-terms.js";
import { InvoicePrefix } from "../value-objects/invoice-prefix.js";

/**
 * L'échéance d'une facture réglée par virement, en jours après son émission.
 * 15 par défaut (Hugo, 2026-11-13).
 */
export const TRANSFER_DUE_DAYS_DEFAULT = 15;
export const TRANSFER_DUE_DAYS_MIN = 1;
/**
 * L441-10 du code de commerce admet 60 jours après l'émission ou 45 jours fin
 * de mois : 45 jours nets respectent les deux, quelle que soit la date
 * d'émission. Un plafond de prudence, pas le maximum légal.
 */
export const TRANSFER_DUE_DAYS_MAX = 45;

/** L'état d'`invoice_issuer`, tel qu'il vit en base. Aucun type Prisma ici. */
export interface InvoiceIssuerSettingsSnapshot {
  readonly legalEntityId: string;
  readonly invoicePrefix: string | null;
  readonly invoiceLatePenaltyRateBasisPoints: number | null;
  readonly invoiceRecoveryIndemnityCents: number | null;
  readonly invoiceEarlyPaymentDiscount: string | null;
  readonly transferDueDaysAfterIssue: number;
  /** La version lue — le verrou optimiste, propre à la facturation. */
  readonly version: number;
  /**
   * L'entité a-t-elle déjà émis une pièce ? Lu en base (`invoice`), jamais
   * écrit : l'agrégat le LIT pour geler le préfixe, et `save` ne l'écrit pas.
   */
  readonly invoicesIssued: boolean;
}

/**
 * **La facturation d'une entité émettrice** — préfixe de numéro, mentions de
 * paiement, échéance au virement (`plan-legal-entities.md`, § 2.2).
 *
 * La règle qu'il garde : **le préfixe est gelé dès la première pièce**. Chaque
 * numéro l'imprime, et une suite qui changerait de nom en cours d'année ne se
 * justifierait plus. La base tient la même règle (`invoice_issuer_prefix_frozen`)
 * pour une pièce émise entre la lecture et l'écriture.
 *
 * Il ne connaît la société que par son identifiant : le nom qui entre dans un
 * refus lui est passé par l'appelant.
 */
export class InvoiceIssuerSettings {
  private constructor(
    readonly legalEntityId: string,
    private prefixValue: InvoicePrefix | null,
    private paymentTermsValue: InvoicePaymentTerms,
    private transferDueDaysValue: number,
    private versionValue: number,
    private readonly invoicesIssuedValue: boolean,
  ) {}

  /**
   * La facturation d'une entité qu'on vient de déclarer : préfixe à choisir,
   * mentions à renseigner (le taux légal n'est qu'une suggestion d'écran),
   * échéance au virement à 15 jours, et rien d'émis.
   */
  static openFor(legalEntityId: string): InvoiceIssuerSettings {
    return new InvoiceIssuerSettings(
      legalEntityId,
      null,
      InvoicePaymentTerms.empty(),
      TRANSFER_DUE_DAYS_DEFAULT,
      0,
      false,
    );
  }

  /** Reconstruit depuis la ligne ; les value objects revalident. */
  static reconstitute(snapshot: InvoiceIssuerSettingsSnapshot): InvoiceIssuerSettings {
    return new InvoiceIssuerSettings(
      snapshot.legalEntityId,
      snapshot.invoicePrefix === null ? null : InvoicePrefix.create(snapshot.invoicePrefix),
      InvoicePaymentTerms.create({
        latePenaltyRateBasisPoints: snapshot.invoiceLatePenaltyRateBasisPoints,
        recoveryIndemnityCents: snapshot.invoiceRecoveryIndemnityCents,
        earlyPaymentDiscount: snapshot.invoiceEarlyPaymentDiscount,
      }),
      snapshot.transferDueDaysAfterIssue,
      snapshot.version,
      snapshot.invoicesIssued,
    );
  }

  get invoicePrefix(): InvoicePrefix | null {
    return this.prefixValue;
  }

  /** Le préfixe est-il gelé ? La fiche l'affiche pour refuser AVANT la saisie. */
  get invoicePrefixFrozen(): boolean {
    return this.invoicesIssuedValue;
  }

  get paymentTerms(): InvoicePaymentTerms {
    return this.paymentTermsValue;
  }

  get transferDueDaysAfterIssue(): number {
    return this.transferDueDaysValue;
  }

  get version(): number {
    return this.versionValue;
  }

  /** L'écriture a réussi sous la version suivante. Appelé par le dépôt seul. */
  persistedAsNextVersion(): void {
    this.versionValue += 1;
  }

  /**
   * Pose le préfixe de numéro. Libre tant que l'entité n'a rien émis ; gelé
   * dès la première pièce (Q-M3, Hugo, 2026-10-22).
   *
   * @param entityName le nom de l'entité, pour un refus qui la nomme.
   * @returns vrai si le préfixe a réellement changé — une saisie rejouée n'est pas un fait.
   * @throws {InvoicePrefixIsFrozenError} l'entité a émis, et le préfixe change.
   */
  setInvoicePrefix(prefix: InvoicePrefix, entityName: string): boolean {
    const current = this.prefixValue;
    if (current !== null && current.equals(prefix)) {
      return false;
    }
    if (this.invoicesIssuedValue) {
      throw new InvoicePrefixIsFrozenError(entityName, current?.value ?? "", prefix.value);
    }
    this.prefixValue = prefix;
    return true;
  }

  /**
   * Règle les mentions de paiement — pénalités, indemnité, escompte. Aucun
   * gel : une facture émise en a pris copie.
   *
   * @returns vrai si quelque chose a changé.
   * @throws {InvalidInvoicePaymentTermsError} une valeur hors de ses bornes.
   */
  setInvoicePaymentTerms(input: InvoicePaymentTermsInput): boolean {
    const terms = InvoicePaymentTerms.create(input);
    if (terms.equals(this.paymentTermsValue)) {
      return false;
    }
    this.paymentTermsValue = terms;
    return true;
  }

  /**
   * Règle l'échéance des factures au virement. Aucun gel : chaque facture
   * fige SA date à l'émission.
   *
   * @returns `false` quand le délai est déjà celui-là.
   * @throws {InvalidLegalEntityError} hors de 1 à 45 jours, ou non entier.
   */
  setTransferDueDays(days: number): boolean {
    if (!Number.isInteger(days) || days < TRANSFER_DUE_DAYS_MIN || days > TRANSFER_DUE_DAYS_MAX) {
      throw new InvalidLegalEntityError(
        "Échéance des factures au virement",
        `au moins ${TRANSFER_DUE_DAYS_MIN} jour et au plus ${TRANSFER_DUE_DAYS_MAX} jours après ` +
          `l'émission (plafond de prudence sous l'article L441-10), en nombre entier — saisissez ` +
          `un délai dans ces bornes`,
      );
    }
    if (days === this.transferDueDaysValue) {
      return false;
    }
    this.transferDueDaysValue = days;
    return true;
  }

  /** L'état complet, à écrire tel quel (`invoicesIssued` n'a pas de colonne). */
  toPersistence(): InvoiceIssuerSettingsSnapshot {
    return {
      legalEntityId: this.legalEntityId,
      invoicePrefix: this.prefixValue?.value ?? null,
      invoiceLatePenaltyRateBasisPoints: this.paymentTermsValue.latePenaltyRateBasisPoints,
      invoiceRecoveryIndemnityCents: this.paymentTermsValue.recoveryIndemnityCents,
      invoiceEarlyPaymentDiscount: this.paymentTermsValue.earlyPaymentDiscount,
      transferDueDaysAfterIssue: this.transferDueDaysValue,
      version: this.versionValue,
      invoicesIssued: this.invoicesIssuedValue,
    };
  }
}
