import type { InvoiceVatBreakdown } from "@lfd/money";

import type { InvoiceBudgetCommitment } from "../value-objects/invoice-budget-commitment.js";

import type { InvoicePriceDiscount } from "../../../documents/domain/services/invoice-price-discount.js";
import type { InvoiceUnitCode } from "../value-objects/invoice-unit.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDeliveryPeriod,
  InvoiceDocumentLine,
  InvoiceDocumentLineV3,
} from "../../../documents/domain/entities/invoice-document.types.js";

/**
 * Les types de **l'agrégat `Invoice`** (plan
 * `documentation/comptabilite/facturation/facture-emise.md`).
 */

/** 380 facture commerciale, 381 avoir — UNTDID 1001, BT-3. */
export const COMMERCIAL_INVOICE = "380";
export const CREDIT_NOTE = "381";
export type InvoiceTypeCode = typeof COMMERCIAL_INVOICE | typeof CREDIT_NOTE;

/**
 * Le vendeur figé, recopié de l'entité au jour de l'émission : son identité,
 * son ICS et le compte où l'argent arrive. Propre au corps de la facture
 * (`le-bloc-invoicing.md`, § 2.1, point 4) ; l'arrêté de l'application a
 * le sien, de même forme.
 */
export interface InvoiceSeller {
  /** L'entité d'origine — opaque, pour retrouver la fiche, jamais pour relire. */
  readonly legalEntityId: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  /** Les lignes d'adresse, prêtes à imprimer, sans les vides. */
  readonly addressLines: readonly string[];
  readonly ics: string;
  readonly creditorIban: string;
  /** `null` : une entité renseignée sans BIC. */
  readonly creditorBic: string | null;
}

/**
 * L'acheteur figé — le **payeur légal** (Q3 : la maison mère pour un site qui
 * suit sa facturation). Un champ vide y est inconnu de la fiche, et
 * l'émission le refuse plutôt que de le deviner. `companyId` est la
 * référence opaque du payeur.
 */
export interface InvoiceBuyer {
  readonly companyId: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siret: string;
  readonly siren: string;
  readonly vatNumber: string;
  /** L'adresse de facturation, prête à imprimer ; vide quand la fiche n'en a pas. */
  readonly billingAddressLines: readonly string[];
}

/**
 * **La sorte d'acheteur** (`plan-facture-libre.md`, § 2.3) : une société de
 * l'annuaire, ou un acheteur ponctuel — un pro hors annuaire, ou un
 * particulier. Elle dit où relire `buyer.companyId`, l'identifiant OPAQUE du
 * payeur. Une VALEUR écrite (`invoice.buyer_kind`) : elle ne se renomme que
 * par migration.
 */
export const INVOICE_BUYER_KINDS = ["company", "one_off_business", "one_off_person"] as const;
export type InvoiceBuyerKind = (typeof INVOICE_BUYER_KINDS)[number];

/** Une société de l'annuaire : la sorte de toute facture de bons. */
export const COMPANY_BUYER_KIND = "company" satisfies InvoiceBuyerKind;

/**
 * Les mentions de la facture, toutes **renseignées** : l'émission refuse tant
 * qu'une manque (`invoiceIssuanceBlockers`). Copiées de l'entité, jamais
 * relues.
 */
export interface InvoiceMentions {
  readonly latePenaltyRateBasisPoints: number;
  readonly recoveryIndemnityCents: number;
  readonly earlyPaymentDiscount: string;
  /** La catégorie d'opération de la réforme : nous livrons des biens. */
  readonly operationCategory: "goods";
  /** L'option pour le paiement de la TVA d'après les débits : jamais prise. */
  readonly vatOnDebits: false;
}

/** Une ligne émise : un produit, à un prix, à un taux (D2), HT repris des bons (F6). */
export interface InvoiceLineInput {
  readonly sku: string;
  readonly label: string;
  readonly unitCode: InvoiceUnitCode;
  /** En millièmes entiers d'unité (`InvoiceQuantity`) — 1 pièce = 1000. */
  readonly quantityThousandths: number;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly amountCents: number;
  /**
   * La remise d'une promotion « dans le prix affiché » (plan
   * `plan-remise-par-ligne.md`, § 18.6) : le prix brut et ses noms ; le net
   * est `unitPriceMillicents`. Absent = aucune remise à chiffrer, et toute
   * facture émise avant ce lot.
   */
  readonly priceDiscount?: InvoicePriceDiscount;
  /**
   * La ligne vient du complément d'un remplacement d'article
   * (`plan-prix-du-remplacement.md`, § 2.3 bis) : le papier imprime sous les
   * lignes du complément la phrase et la remise de plafond (sa clé de
   * remise, `substitution_ceiling:<complément>`), le Factur-X la cite en note
   * de ligne. Absent : une autre ligne, et toute facture émise avant.
   */
  readonly substitution?: {
    /** Le numéro du complément (CMD-…). */
    readonly supplementReference: string;
    /** « Remplacement de 10 × Croissant (CMD-1042) », ou « Complément de CMD-1042 ». */
    readonly phrase: string;
  };
  /** L'écart d'arrondi des bons regroupés sur la ligne (`InvoiceDocumentLine.roundingCents`). */
  readonly roundingCents?: number;
}

/**
 * Un bon couvert (BT-13) et sa date de livraison **réelle** — `null` tant
 * qu'aucun fait de retrait ou de tournée ne la donne : jamais la date
 * demandée à sa place.
 */
export interface InvoiceOrderReference {
  readonly reference: string;
  /** `AAAA-MM-JJ`, ou `null` : non livré (ou inconnu) au jour de l'émission. */
  readonly receivedOn: string | null;
  /**
   * Les bons de livraison remis qu'elle facture, par rang (plan E6 § 11, E6c2) :
   * cités par la ligne de référence. Absent d'une facture émise avant E6c2.
   */
  readonly deliveryNoteNumbers?: readonly string[];
  /**
   * La livraison offerte du bon, figée à l'émission : la pièce la dit sans
   * relire la commande. Absente = rien d'offert, ou pièce émise avant.
   */
  readonly freeDelivery?: InvoiceFreeDelivery;
  /**
   * La référence de commande donnée par le client (« PO-2026-0778 »), figée
   * à l'émission, relue sous le verrou de la commande ; l'avoir la recopie.
   * Absente : le bon n'en porte pas, ou la pièce est d'avant la colonne.
   * Elle n'entre dans aucune clé : un bon ne quitte jamais sa facture pour
   * elle.
   */
  readonly externalOrderNumber?: string;
  /**
   * Le HT du bon tel que la facture le compte (`orderPretaxCents`), figé à
   * l'émission : la somme de ceux d'une facture vaut sa base imposable, et la
   * page de correspondance des bons l'imprime. Absent sur un avoir, dont le
   * montant ne se découpe pas par bon, et sur une pièce d'avant la colonne.
   */
  readonly pretaxCents?: number;
}

/**
 * **La livraison offerte d'un bon, telle que la facture la cite** (plan
 * `frais-et-livraison-offerte.md`). AFFICHÉE, pas comptable : le frais
 * facturé vaut déjà 0, aucun montant, aucune TVA, aucun total n'en dépend.
 */
export interface InvoiceFreeDelivery {
  /** Ce que la livraison aurait coûté, HT, en centimes. */
  readonly waivedCents: number;
  /** La même chose TTC quand la commande l'a figée, `null` sinon. */
  readonly waivedTtcCents: number | null;
  /** Le libellé figé de la promotion qui l'a offerte ; absent = le franco de la route. */
  readonly label?: InvoiceFreeDeliveryLabel;
}

/** Un libellé figé, trois langues. */
export interface InvoiceFreeDeliveryLabel {
  readonly fr: string;
  readonly en: string;
  readonly it: string;
}

/** UNTDID 4461 — le prélèvement SEPA, le moyen de la facture du mois. */
export const SEPA_DIRECT_DEBIT = "59";

/**
 * UNTDID 4461 — la carte bancaire : le moyen d'une facture carte (lot E5a),
 * déjà réglée à l'émission.
 */
export const BANK_CARD = "48";

/**
 * Le prélèvement SEPA sous le mandat EFFECTIF du payeur au jour de
 * l'émission (BG-16, lot E4). L'ICS (BT-90) se relit sur le vendeur figé ;
 * la RUM (BT-89) est la seule chose que le mandat ajoute. Un lot préparé
 * plus tard sous un autre mandat ne réécrit pas la facture.
 */
export interface SepaDirectDebitMeans {
  readonly code: typeof SEPA_DIRECT_DEBIT;
  /** BT-89 — la RUM du mandat. */
  readonly mandateReference: string;
}

/**
 * La carte (lot E5a) : rien d'autre que le code. Ni le numéro masqué ni le
 * réseau (BG-18) ne sont connus ici — Stripe les garde, et une valeur
 * devinée serait pire qu'une absence.
 */
export interface BankCardMeans {
  readonly code: typeof BANK_CARD;
}

/**
 * UNTDID 4461 — le virement SEPA : le moyen de la facture d'une période au
 * virement (`le-paiement-par-virement.md`, V5, K10).
 */
export const SEPA_CREDIT_TRANSFER = "58";

/**
 * Le virement (K10) : rien d'autre que le code. Le compte à créditer (BT-84,
 * l'IBAN de l'entité) se relit sur le vendeur figé, comme l'ICS du
 * prélèvement ; la référence à reporter (BT-83) est le numéro de la facture.
 * Les recopier ici ferait deux vérités sur la même pièce.
 */
export interface SepaCreditTransferMeans {
  readonly code: typeof SEPA_CREDIT_TRANSFER;
}

/** Le moyen de paiement figé à l'émission (BG-16). */
export type InvoicePaymentMeans = SepaDirectDebitMeans | BankCardMeans | SepaCreditTransferMeans;

/** La RUM d'un prélèvement ; `null` pour tout autre moyen, ou aucun. */
export function mandateReferenceOf(means: InvoicePaymentMeans | null): string | null {
  return means?.code === SEPA_DIRECT_DEBIT ? means.mandateReference : null;
}

/**
 * **Ce qui a déjà été payé** à l'émission (BT-113, lot E5a) : une facture
 * carte est ACQUITTÉE — le montant encaissé et le jour (local) de
 * l'encaissement. Le reste dû (BT-115) en découle : TTC + arrondi − déjà payé.
 */
export interface InvoicePrepayment {
  readonly amountCents: number;
  /** `AAAA-MM-JJ` — le jour local de l'encaissement. */
  readonly paidOn: string;
  /**
   * **L'arrondi** (BT-114), en centimes signés, nul presque partout. Il vit
   * ici, et nulle part ailleurs, parce qu'il n'existe que sur une facture
   * acquittée : la TVA d'une facture se calcule une fois sur le total, alors
   * que les paiements qu'elle constate ont chacun arrondi la leur ; l'arrondi
   * rapproche le TTC de l'encaissé, il ne change ni la base ni la TVA.
   */
  readonly roundingCents: number;
}

/**
 * **La période facturée** (BT-73, BT-74) : celle du payeur — semaine, quinzaine,
 * mois —, premier et dernier jour INCLUS. Un bon rattrapé peut avoir été livré
 * avant elle : elle dit la période que la facture clôt, pas ses livraisons.
 */
export interface InvoiceBillingPeriod {
  /** `AAAA-MM-JJ`. */
  readonly start: string;
  /** `AAAA-MM-JJ`, au plus tôt `start`. */
  readonly end: string;
}

/**
 * Tout ce que la facture fige, sauf ses lignes (`le-bloc-invoicing.md`,
 * § 5). Le rendu ne lit que cette part et les lignes v2 (`InvoiceDocument`).
 */
export interface InvoiceHead {
  readonly id: string;
  readonly number: string;
  readonly type: InvoiceTypeCode;
  /** L'id de la facture corrigée, pour un avoir ; `null` pour une facture. */
  readonly correctedInvoiceId: string | null;
  readonly correctedInvoiceNumber: string | null;
  readonly legalEntityId: string;
  /**
   * L'application qui a vendu la pièce (`IssuingApplication`), recopiée de la
   * demande ; un avoir porte celle de la facture qu'il corrige.
   */
  readonly issuingApplication: string;
  /** La sorte d'acheteur ; un avoir porte celle de la facture qu'il corrige. */
  readonly buyerKind: InvoiceBuyerKind;
  /** `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  /** `AAAA-MM-JJ` ; `null` pour un avoir ou une facture rien à payer (`nothingDue`). */
  readonly dueOn: string | null;
  readonly seller: InvoiceSeller;
  readonly buyer: InvoiceBuyer;
  /** `null` quand elle ne diffère pas de l'adresse de facturation. */
  readonly deliveryAddressLines: readonly string[] | null;
  readonly orders: readonly InvoiceOrderReference[];
  /**
   * La période d'une facture périodique. Absente : une facture qui n'en a pas,
   * une pièce émise avant qu'elle soit figée, ou un avoir, qui n'en porte jamais.
   */
  readonly billingPeriod?: InvoiceBillingPeriod;
  readonly vat: InvoiceVatBreakdown;
  readonly mentions: InvoiceMentions;
  /** `null` : aucun mandat unique à l'émission, un avoir, ou rien à payer. */
  readonly paymentMeans: InvoicePaymentMeans | null;
  /**
   * **Rien à payer** : une facture (380) à total nul, sans échéance ni moyen,
   * « rien à régler » dès l'émission. C'est le drapeau, et non `dueOn === null`,
   * qui la distingue d'un avoir ; `false` sur un avoir.
   */
  readonly nothingDue: boolean;
  /** `null` : rien n'était payé à l'émission (facture du mois), ou un avoir. */
  readonly prepayment: InvoicePrepayment | null;
  /**
   * L'engagement budgétaire d'un organisme public (BT-13, BT-10), figé à
   * l'émission, recopié par l'avoir ; `null` sans engagement.
   */
  readonly budgetCommitment: InvoiceBudgetCommitment | null;
  readonly documentKey: string | null;
  readonly documentSha256: string | null;
}

/** Le format du corps que l'émission écrit (`le-bloc-invoicing.md`, § 5). */
export const INVOICE_BODY_V2 = 2;

/** Une pièce au corps v2 : des lignes génériques, celles que le rendu imprime. */
export interface InvoiceStateV2 extends InvoiceHead {
  readonly bodyVersion: typeof INVOICE_BODY_V2;
  readonly lines: readonly InvoiceDocumentLine[];
}

/**
 * Le format du corps de la facture émise sans bon (`plan-facture-libre.md`,
 * § 2.9) : groupes titrés, remise de ligne en montant, motifs des remises et
 * frais de document. Le v2 reste figé par sa fixture ; un sous-total de
 * groupe imprimé est un nouveau format, pas une retouche.
 */
export const INVOICE_BODY_V3 = 3;

/**
 * Une pièce au corps v3 : les lignes v3, les motifs de document, et — sur la
 * facture — la livraison, ou — sur l'avoir — son motif. L'avoir d'une facture
 * libre ne redit pas la livraison : il cite la facture qu'il corrige
 * (`plan-facture-libre.md`, § 2.12 sexies).
 */
export interface InvoiceStateV3 extends InvoiceHead {
  readonly bodyVersion: typeof INVOICE_BODY_V3;
  readonly lines: readonly InvoiceDocumentLineV3[];
  readonly allowanceChargeReasons: readonly InvoiceAllowanceChargeReason[];
  /** Présente sur une facture (380) ; absente sur un avoir (381). */
  readonly deliveryPeriod?: InvoiceDeliveryPeriod;
  /** Le motif imprimé d'un avoir (381) ; absent sur une facture. */
  readonly creditReason?: string;
}

/** Tout ce que la facture fige — la forme persistée et relue, au corps v2 ou v3. */
export type InvoiceState = InvoiceStateV2 | InvoiceStateV3;

/**
 * La tête d'une pièce, sans son corps : ce qu'un avoir recopie de la facture
 * qu'il corrige. Les motifs de document et la livraison d'un corps v3 sont
 * du corps : l'avoir les reprend ou non selon son propre corps. La période
 * facturée reste à la facture : un avoir n'en porte pas.
 */
export function invoiceHeadOf(state: InvoiceState): Omit<InvoiceHead, "billingPeriod"> {
  if (state.bodyVersion === INVOICE_BODY_V3) {
    const {
      bodyVersion: _version,
      lines: _lines,
      allowanceChargeReasons: _reasons,
      deliveryPeriod: _delivery,
      creditReason: _reason,
      billingPeriod: _period,
      ...head
    } = state;
    return head;
  }
  const { bodyVersion: _version, lines: _lines, billingPeriod: _period, ...head } = state;
  return head;
}

/**
 * Le type de sujet sous lequel une facture est réglée par le bloc `payment`
 * (le virement reçu, `payment.transfer_allocation.subject_type`). Une VALEUR
 * écrite : elle ne se renomme que par migration.
 */
export const INVOICE_PAYMENT_SUBJECT = "invoice";
