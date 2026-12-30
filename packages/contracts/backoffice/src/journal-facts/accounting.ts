import { z } from "zod";

import {
  ADJUSTMENT_PROPOSAL_GESTURES,
  DELIVERED_REVIEW_LINE_PARTS,
  DELIVERED_REVIEW_REASON_CODES,
} from "@lfd/contracts";
import { billingRhythmKindSchema } from "@lfd/contracts";
import { mandateStatusSchema } from "@lfd/contracts";
import { collectionMeansSchema } from "@lfd/contracts";
import { freeChargeNatureSchema } from "../payment-link.js";
import { cardGroupingSchema } from "../payer-card-invoicing.js";
import { COLLECTION_FACTS } from "./collection.js";
import { COLLECTION_TEST_FACTS } from "./collection-test.js";
import { CARD_PAYMENT_FACTS } from "./card-payment.js";
import { MANUAL_INVOICING_FACTS } from "./manual-invoicing.js";
import { MANUAL_QUOTE_FACTS } from "./manual-quotes.js";
import { PAYMENT_REFUND_FACTS } from "./order-refunds.js";
import { RETAIL_SALE_FACTS } from "./retail-sales.js";
import {
  basisPoints,
  cents,
  clockTime,
  count,
  day,
  days,
  fact,
  instant,
  named,
  payload,
  ref,
  retired,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/**
 * **La comptabilité** — notre entité émettrice et les mandats SEPA qui nous
 * autorisent à prélever. Jamais une coordonnée bancaire : un compte se
 * reconnaît à ses quatre derniers caractères, un mandat à sa RUM.
 *
 * Lot B du plan des phrases (2026-09-19) : chaque fait porte le nom de son
 * sujet au moment du fait (`subjectLabel`, D6) — le nom de l'entité, la RUM du
 * mandat, le titulaire du RIB — et la société qu'un mandat engage y est citée
 * avec son nom du moment (D5). Les formes d'avant restent dans `history`.
 */

/**
 * Ajoute le nom du sujet à une charge, et garde la forme d'avant en historique :
 * la plupart des charges de la famille ont changé de cette seule façon.
 */
function labelled<S extends z.ZodRawShape>(shape: S) {
  return fact(payload({ subjectLabel: subjectLabel(), ...shape }), [payload(shape)]);
}

const sepaScheme = () => z.enum(["CORE", "B2B"]);

/** Un rythme de facturation tel que le journal le garde : un genre et ses jours. */
const billingRhythm = () =>
  z.strictObject({
    kind: billingRhythmKindSchema,
    days: z.array(z.number().int()),
  });

/** Qui a agi : un agent, ou le client lui-même. */
const actorChannel = () => z.enum(["staff", "customer"]);

/**
 * Le mandat, et la société qu'il engage — citée avec son nom du moment.
 * `subjectLabel` : la RUM, le nom que le débiteur a sur son papier.
 */
const mandate = {
  subjectLabel: subjectLabel(),
  company: named("company"),
  /** La RUM — la référence que le débiteur a sur son papier. */
  reference: z.string(),
};

/** La forme d'avant le lot B : la société par son seul identifiant. */
const mandateBefore = {
  companyId: ref("company"),
  reference: z.string(),
};

const draftVoidingCause = () =>
  z.enum([
    "bank_account_changed",
    "mandate_options_changed",
    "mandate_scheme_changed",
    "mandate_defaults_changed",
  ]);

export const ACCOUNTING_FACTS = {
  /** `subjectLabel` : le nom de l'entité — le même que `name` à sa déclaration. */
  "legal_entity.declared": labelled({ name: z.string(), siren: z.string() }),
  /** Le nom APRÈS correction : les documents émis ont pris copie de l'ancien. */
  "legal_entity.corrected": labelled({ name: z.string() }),
  /** L'ICS — donnée publique, attribuée une seule fois. */
  "legal_entity.creditor_identifier_assigned": labelled({ ics: z.string() }),
  /** Le compte CONFIRMÉ change : première saisie, ou proposition confirmée. */
  "legal_entity.creditor_account_changed": labelled({ last4: z.string() }),
  /**
   * Une modification du compte est proposée, en attente de la confirmation
   * d'un second membre (T0, `le-paiement-par-virement.md`).
   * `pendingId` désigne la saisie ; l'IBAN n'y figure que par ses quatre
   * derniers caractères.
   */
  "legal_entity.creditor_account_proposed": labelled({
    pendingId: z.string(),
    last4: z.string(),
  }),
  /** Une proposition en attente est annulée ; le compte confirmé ne bouge pas. */
  "legal_entity.creditor_account_proposal_cancelled": labelled({
    pendingId: z.string(),
    last4: z.string(),
  }),
  "legal_entity.pre_notification_changed": labelled({ days: days() }),
  /** L'échéance des factures au virement, en jours après l'émission, APRÈS le changement (V6). */
  "legal_entity.transfer_due_days_changed": labelled({ days: days() }),
  /**
   * Le calendrier de prélèvement APRÈS le changement (plan
   * `prelevement-automatique.md`, PA1). `daysAfterClosure` nul = le délai
   * de pré-notification ; cut-off nul = « à renseigner ».
   */
  "legal_entity.collection_schedule_changed": labelled({
    delayHours: count(),
    daysAfterClosure: days().nullable(),
    depositCutoffBusinessDays: count().nullable(),
    depositCutoffTime: clockTime().nullable(),
  }),
  /**
   * Les plafonds de la banque pour UN schéma, APRÈS le réglage (PL1,
   * `plan-plafonds-de-la-banque.md`). Chaque montant nul = « non renseigné ».
   * Né avec son `subjectLabel` : aucune forme d'avant à garder.
   */
  "legal_entity.bank_collection_limits_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      scheme: sepaScheme(),
      perDebitCents: cents().nullable(),
      perRemittanceCents: cents().nullable(),
      monthlyCents: cents().nullable(),
    }),
  ),
  /**
   * Le rythme UNIQUE de l'entité (R2) — RETIRÉ en M1 (plan
   * `plan-rythme-de-facturation.md`, §16.6) : le geste n'existe plus, les dates
   * se règlent par mode. Gardé pour que ses lignes de dev se lisent encore.
   */
  "legal_entity.billing_rhythm_changed": retired(
    payload({
      subjectLabel: subjectLabel(),
      from: billingRhythm(),
      to: billingRhythm(),
      effectiveAt: instant().nullable(),
    }),
  ),
  /**
   * Les dates d'un MODE de facturation (§16.6-7) : `from` les dates en vigueur
   * à la prise d'effet, `to` celles programmées, `effectiveAt` la clôture du
   * mode où elles prennent effet. `cancelled` : le programmé `from` est annulé,
   * `to` reste en vigueur.
   */
  "legal_entity.billing_mode_dates_changed": labelled({
    mode: billingRhythmKindSchema,
    from: z.array(z.number().int()),
    to: z.array(z.number().int()),
    effectiveAt: instant(),
    cancelled: z.boolean(),
  }),
  /**
   * Le mode de facturation d'un PAYEUR (§16.6-7) — sujet : le payeur.
   * `effectiveAt` : la prochaine clôture de sa suite actuelle, ou la dernière
   * passée quand `immediate`. `cancelled` :
   * le passage à `from` est annulé, `to` reste en vigueur.
   */
  "payer.billing_mode_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      from: billingRhythmKindSchema,
      to: billingRhythmKindSchema,
      effectiveAt: instant(),
      cancelled: z.boolean(),
      /** Posé immédiatement, daté de la dernière clôture passée ; absent des faits d'avant. */
      immediate: z.boolean().optional(),
    }),
  ),
  /**
   * Le MOYEN d'encaissement d'un payeur — prélèvement, virement ou carte par
   * lien (plan
   * `le-paiement-par-virement.md`, V10) ; sujet : le payeur.
   * `effectiveAt` : la prochaine clôture de sa suite, ou la dernière passée
   * quand `immediate`. `cancelled` : le passage à `from` est annulé, `to`
   * reste en vigueur. `reason` : le motif du geste, absent d'une annulation.
   */
  "payer.collection_means_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      from: collectionMeansSchema,
      to: collectionMeansSchema,
      effectiveAt: instant(),
      cancelled: z.boolean(),
      immediate: z.boolean(),
      reason: z.string().nullable(),
    }),
  ),
  /**
   * La FACTURE DES PAIEMENTS PAR CARTE d'un payeur — une par commande ou
   * regroupée par période (`plan-facture-carte-regroupee.md`, § 3.2) ;
   * sujet : le payeur. `effectiveAt` : la prochaine clôture de sa suite, ou
   * la dernière passée quand `immediate`.
   */
  "payer.card_invoicing_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      from: cardGroupingSchema,
      to: cardGroupingSchema,
      effectiveAt: instant(),
      immediate: z.boolean(),
      reason: z.string(),
    }),
  ),
  /**
   * Le changement programmé de la facture des paiements par carte d'un payeur
   * est annulé avant sa prise d'effet ; sujet : le payeur. `from` ne vaudra
   * pas, `to` reste en vigueur.
   */
  "payer.card_invoicing_cancelled": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      from: cardGroupingSchema,
      to: cardGroupingSchema,
      effectiveAt: instant(),
    }),
  ),
  /**
   * La FACTURE REGROUPÉE des paiements par carte d'un payeur n'a pas pu
   * partir à sa clôture (`plan-facture-carte-regroupee.md`, § 8.3) ; sujet :
   * le payeur. `message` : le refus en clair. Ses commandes reçoivent chacune
   * leur facture seule. JAMAIS un montant non facturé.
   */
  "payer.card_grouped_invoice_blocked": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      periodClosesAt: instant(),
      periodLabel: z.string().min(1),
      message: z.string().min(1),
    }),
  ),
  /** Le code comptable d'un payeur est validé, et figé ; sujet : le payeur. */
  "payer.ledger_code_assigned": fact(payload({ subjectLabel: subjectLabel(), code: z.string() })),
  /** Un fichier de l'export comptable est généré ; sujet : la société émettrice. */
  "ledger_export.created": fact(
    payload({ subjectLabel: subjectLabel(), reference: z.string().min(1), pieceCount: count() }),
  ),
  /**
   * Une FACTURE LIBRE est émise par le staff (`plan-facture-libre.md`, § 2.7) ;
   * sujet : la facture, nommée par son numéro. `buyerName` : l'acheteur figé
   * sur la pièce — un client, ou un acheteur saisi sur place. `settlement` :
   * le moyen choisi.
   */
  "invoice.manually_issued": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      buyerName: z.string().min(1),
      buyerKind: z.enum(["company", "one_off_business", "one_off_person"]),
      activityName: z.string().min(1),
      settlement: z.enum(["transfer", "on_account", "offered"]),
      totalCents: cents(),
    }),
  ),
  /**
   * Le CHOIX COMPTABLE D'UNE FACTURE LIBRE change après son émission
   * (`plan-articles-de-la-facture-libre.md`, § 2.10) ; sujet : la facture.
   * `from`, `to` : les activités, « À ranger » et « Hors circuits » comprises.
   */
  "invoice.manual_activity_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: named("accounting_activity"),
      to: named("accounting_activity"),
    }),
  ),
  /**
   * L'AVOIR D'UNE FACTURE LIBRE est émis par le staff
   * (`plan-facture-libre.md`, § 2.6 bis) ; sujet : l'avoir, nommé par son
   * numéro. `invoice` : la facture qu'il corrige. `scope` : `total` (tout ce
   * qui restait), `partial` (un montant saisi). `reason` : le motif imprimé.
   */
  "invoice.manual_credit_note_issued": fact(
    payload({
      subjectLabel: subjectLabel(),
      invoice: named("invoice"),
      buyerName: z.string().min(1),
      scope: z.enum(["total", "partial"]),
      reason: z.string().min(1),
      totalCents: cents(),
    }),
  ),
  /**
   * Un VIREMENT REÇU saisi depuis le relevé (plan
   * `le-paiement-par-virement.md`, V7) ; sujet : le payeur.
   * `reference` : ce que le relevé porte, tel que le client l'a écrit.
   * `invoices` : les numéros des factures réglées, dans l'ordre saisi.
   */
  "bank_transfer.received": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      amountCents: cents(),
      receivedOn: day(),
      reference: z.string().min(1),
      invoices: z.array(z.string().min(1)).min(1),
    }),
  ),
  /** La constitution automatique — un fait distinct du calendrier. */
  "legal_entity.auto_collection_enabled": labelled({}),
  "legal_entity.auto_collection_disabled": labelled({}),
  /** La procédure de prélèvement simplifiée est choisie, ou la complète reprise. */
  "legal_entity.simplified_collection_enabled": labelled({}),
  "legal_entity.simplified_collection_disabled": labelled({}),
  /**
   * L'émission automatique des factures, allumée ou éteinte. `since` :
   * l'instant d'allumage — seules les clôtures dont l'émission tombe après
   * partent toutes seules.
   */
  "legal_entity.auto_invoicing_enabled": fact(
    payload({ subjectLabel: subjectLabel(), since: instant() }),
  ),
  "legal_entity.auto_invoicing_disabled": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * Les mentions de paiement de la facture APRÈS le changement (plan
   * `facture-emise.md`). Chacune nulle = « à renseigner ».
   */
  "legal_entity.invoice_payment_terms_changed": labelled({
    latePenaltyRateBasisPoints: basisPoints().nullable(),
    recoveryIndemnityCents: cents().nullable(),
    earlyPaymentDiscount: z.string().nullable(),
  }),
  /** Le préfixe de numéro des factures, avant et après (lot ZA) ; gelé dès la première pièce. */
  "legal_entity.invoice_prefix_set": labelled({ from: z.string().nullable(), to: z.string() }),
  "legal_entity.mandate_scheme_changed": labelled({ from: sepaScheme(), to: sepaScheme() }),
  "legal_entity.archived": labelled({}),
  "legal_entity.restored": labelled({}),

  "payment_mandate.minted": fact(payload({ ...mandate, via: actorChannel() }), [
    payload({ ...mandateBefore, via: actorChannel() }),
  ]),
  "payment_mandate.proof_attached": fact(
    payload({ ...mandate, fileName: z.string(), via: actorChannel() }),
    [payload({ ...mandateBefore, fileName: z.string(), via: actorChannel() })],
  ),
  /** Le scan d'un mandat actif remplacé ; `signedAt` égale l'ancienne si seul le scan était mauvais. */
  "payment_mandate.proof_corrected": fact(
    payload({
      ...mandate,
      fileName: z.string(),
      signedAt: day(),
      previousSignedAt: day(),
      reason: z.string(),
    }),
  ),
  "payment_mandate.signed": fact(
    payload({
      ...mandate,
      /** La date du PAPIER ; l'instant de la saisie est celui de la ligne. */
      signedAt: day(),
      /** Le mandat actif révoqué dans la même transaction, s'il y en avait un — nommé par sa RUM. */
      replacedMandate: named("payment_mandate").nullable(),
    }),
    [
      payload({
        ...mandateBefore,
        signedAt: day(),
        replacedMandateId: ref("payment_mandate").nullable(),
      }),
    ],
  ),
  /** L'identifiant du fournisseur d'e-mail ; `null` en mode à blanc. */
  "payment_mandate.sent": fact(payload({ ...mandate, providerId: z.string().nullable() }), [
    payload({ ...mandateBefore, providerId: z.string().nullable() }),
  ]),
  "payment_mandate.revoked": fact(
    payload({ ...mandate, previousStatus: mandateStatusSchema, via: z.literal("staff") }),
    [payload({ ...mandateBefore, previousStatus: mandateStatusSchema, via: z.literal("staff") })],
  ),
  "payment_mandate.draft_voided": fact(
    payload({ ...mandate, cause: draftVoidingCause(), via: actorChannel() }),
    [payload({ ...mandateBefore, cause: draftVoidingCause(), via: actorChannel() })],
  ),
  /**
   * Le sujet est le RIB (`company_bank_account`) : les zones 14 et 19 vivent sur
   * sa ligne. `subjectLabel` : son titulaire, le nom sous lequel l'écran le montre.
   */
  "payment_mandate.options_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      company: named("company"),
      debtorReference: z.string(),
      contractNumber: z.string(),
      via: actorChannel(),
    }),
    [
      payload({
        companyId: ref("company"),
        debtorReference: z.string(),
        contractNumber: z.string(),
        via: actorChannel(),
      }),
    ],
  ),
  "payment_mandate.proof_purged": fact(
    payload({ ...mandate, cause: z.enum(["proof_replaced", "draft_voided"]) }),
    [payload({ ...mandateBefore, cause: z.enum(["proof_replaced", "draft_voided"]) })],
  ),

  /**
   * Un lien de paiement libre est créé (plan liens de paiement §2b). Sujet :
   * la société à qui il s'adresse (`subjectLabel` = son nom) ; le lien est
   * cité par son libellé, celui que le client lit sur la page Stripe.
   */
  "payment_link.created": fact(
    payload({
      subjectLabel: subjectLabel(),
      paymentLink: named("payment_link"),
      amountCents: cents(),
      /** La nature de la demande ; absente des faits d'avant le registre. */
      nature: freeChargeNatureSchema.optional(),
    }),
  ),
  /** Le staff l'a retiré avant règlement. */
  "payment_link.cancelled": fact(
    payload({
      subjectLabel: subjectLabel(),
      paymentLink: named("payment_link"),
      amountCents: cents(),
    }),
  ),
  /**
   * Un remboursement constaté sur le paiement d'un lien libre (plan du lien
   * vers un sujet, §5.5) : la demande de paiement libre ne change pas d'état, le journal
   * de la société le dit. `refundedCents` est le cumul des remboursements
   * réussis après ce constat. Auteur : le système.
   */
  "payment_link.refunded": fact(
    payload({
      subjectLabel: subjectLabel(),
      paymentLink: named("payment_link"),
      amountCents: cents(),
      refundedCents: cents(),
      status: z.enum(["pending", "requires_action", "succeeded", "failed", "canceled"]),
    }),
  ),
  /**
   * Le plafond d'un lien libre, posé par la comptabilité (Hugo, 2026-09-25).
   * `null` = aucun plafond. `subjectLabel` : le nom du réglage — une ligne
   * unique n'en a pas d'autre.
   */
  "accounting_settings.payment_link_cap_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: cents().nullable(),
      to: cents().nullable(),
    }),
  ),
  /**
   * « Le pointage retient la facture », allumé ou éteint par la comptabilité
   * (`le-pointage-et-les-rattrapages.md`). `enabledFrom` : la mise en
   * service en vigueur après le geste — reposée à chaque allumage.
   */
  "accounting_settings.pointage_hold_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.boolean().nullable(),
      to: z.boolean(),
      enabledFrom: instant(),
    }),
  ),
  /**
   * « Validation à quatre yeux », allumée ou éteinte. `from` : `null` quand
   * la ligne n'existait pas (allumée par défaut).
   */
  "accounting_settings.four_eyes_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.boolean().nullable(),
      to: z.boolean(),
    }),
  ),
  /**
   * Des bons d'un payeur pointés en un geste, pour la clôture dite. Sujet :
   * le payeur. `orders` : les références pointées par ce geste, jamais celles
   * qui l'étaient déjà.
   */
  "order_pointage.pointed": fact(
    payload({
      subjectLabel: subjectLabel(),
      periodClosesAt: instant(),
      orders: z.array(z.string().min(1)).min(1),
      note: z.string(),
    }),
  ),
  /**
   * Des commandes internes d'un restaurant pointées en un geste, pour un
   * mois civil de Paris (`commandes-a-zero-et-offertes.md`, § 8).
   * Sujet : la société du restaurant. Aucune clôture de facturation en jeu.
   * `orders` : les références pointées par ce geste, jamais celles qui
   * l'étaient déjà.
   */
  "in_house_orders.pointed": fact(
    payload({
      subjectLabel: subjectLabel(),
      /** `AAAA-MM`, mois civil de Paris — l'écriture que la commande a jugée. */
      month: z.string().min(1),
      orders: z.array(z.string().min(1)).min(1),
      note: z.string(),
    }),
  ),
  /**
   * Le pointage d'un bon ne vaut plus. Sujet : la commande. `cause` : dépointé
   * à la main (`staff`), rattrapé après pointage (`adjusted`), ou son solde
   * corrigé après pointage (`settlement_corrected`).
   */
  "order_pointage.retracted": fact(
    payload({
      subjectLabel: subjectLabel(),
      cause: z.enum(["staff", "adjusted", "settlement_corrected"]),
    }),
  ),

  // ─── La validation à deux des rattrapages d'argent
  // (`le-pointage-et-les-rattrapages.md`) ───
  // Sujet : la commande, `subjectLabel` = son numéro à la proposition. Un fait
  // par transition ; le retour à l'attente après une panne n'en a pas.

  /**
   * Un rattrapage d'argent proposé, qui attend la validation d'une autre
   * personne. `reasonCode` : le motif — pour l'annulation constatée, sa cause.
   */
  "accounting_adjustment_proposal.proposed": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      gesture: z.enum(ADJUSTMENT_PROPOSAL_GESTURES),
      reasonCode: z.string().min(1),
      reason: z.string(),
    }),
  ),
  /** Validée : le geste a eu lieu chez son propriétaire, la trace est écrite. */
  "accounting_adjustment_proposal.approved": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      gesture: z.enum(ADJUSTMENT_PROPOSAL_GESTURES),
      /** Vrai : validée par son auteur, qui en tient le droit. */
      selfApproved: z.boolean(),
      /**
       * Pourquoi l'auteur a validé lui-même : son droit propre, ou la
       * validation à quatre yeux éteinte. Absent : une autre personne, ou un
       * fait écrit avant ce champ.
       */
      selfApprovalGround: z.enum(["granted_right", "four_eyes_off"]).optional(),
      /**
       * Les motifs propres des lignes de « Revoir le bon remis » : une ligne
       * par écart qui ne porte pas le motif commun. Absent : un autre geste,
       * aucune ligne à motif propre, ou un fait écrit avant ce champ — le
       * lecteur lit alors le motif commun.
       */
      lineReasons: z
        .array(
          z.strictObject({
            part: z.enum(DELIVERED_REVIEW_LINE_PARTS),
            sku: z.string().min(1),
            reasonCode: z.enum(DELIVERED_REVIEW_REASON_CODES),
            reason: z.string().min(1),
          }),
        )
        .optional(),
      /**
       * Les remplacements de « Revoir le bon remis » dont l'article
       * d'origine est laissé au client : « En remplacement de N × X, laissé
       * au client ». Absent : aucun, un autre geste, ou un fait écrit avant
       * ce champ.
       */
      keptOriginals: z
        .array(
          z.strictObject({
            replacedSku: z.string().min(1),
            replacedQuantity: z.number().int().min(1),
            replacementSku: z.string().min(1),
            replacementQuantity: z.number().int().min(1),
          }),
        )
        .optional(),
    }),
  ),
  /** Refusée par un validateur, avec sa note ; rien n'a changé. */
  "accounting_adjustment_proposal.rejected": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      note: z.string().min(1),
    }),
  ),
  /** Retirée par son auteur ; rien n'a changé. */
  "accounting_adjustment_proposal.withdrawn": fact(
    payload({ subjectLabel: subjectLabel(), proposalId: z.string().min(1) }),
  ),
  /** Le propriétaire du geste l'a refusé à la validation ; la proposition est close. */
  "accounting_adjustment_proposal.failed": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      message: z.string().min(1),
    }),
  ),

  // ─── La fidélité (plan `plan-points-de-fidelite.md`, lot A, 2026-09-26) ───
  // Sujet : le TITULAIRE — la société (`company`) ou la personne (`user`),
  // `subjectLabel` = son nom, omis plutôt qu'inventé quand une personne n'en a
  // pas (même règle que les faits d'une personne). Un bon se cite par un nom
  // qui dit son montant : il n'en a pas d'autre.

  /**
   * Le réglage du programme, posé en entier par la comptabilité. Sujet :
   * `loyalty_settings`, `subjectLabel` = le nom du réglage.
   */
  "loyalty_settings.set": fact(
    payload({
      subjectLabel: subjectLabel(),
      pointsPerStep: count(),
      stepValueCents: cents(),
      openToPublic: z.boolean(),
      openToPro: z.boolean(),
      voucherValidityDays: days(),
      // Le bonus de bienvenue (plan bienvenue, lot B, 2026-10-11) — `null` =
      // aucun ; absent des faits écrits avant lui.
      welcomeBonusPoints: count().nullable().optional(),
    }),
  ),
  /** Une commande remise et réglée a rapporté des points (lot D). */
  "loyalty.points_earned": fact(
    payload({ subjectLabel: subjectLabel().optional(), points: count(), order: named("order") }),
  ),
  /**
   * Le bonus de bienvenue d'une personne devenue un compte (plan bienvenue,
   * lot C, 2026-10-11) — une fois par personne, au montant du réglage du moment.
   */
  "loyalty.welcome_bonus_credited": fact(
    payload({ subjectLabel: subjectLabel().optional(), points: count() }),
  ),
  /**
   * Un geste motivé du staff sur le livre — signé. `voucher` cite le bon dont
   * l'annulation a recrédité les points ; `null` pour un ajustement libre.
   */
  "loyalty.points_adjusted": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      points: z.number().int(),
      reason: z.string(),
      voucher: named("loyalty_voucher").nullable(),
    }),
  ),
  /** Des points convertis en bon de fidélité : son montant, son coût, sa date limite. */
  "loyalty.voucher_issued": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      valueCents: cents(),
      pointsCost: count(),
      expiresAt: instant(),
    }),
  ),
  /** Un bon disponible a passé sa date limite. */
  "loyalty.voucher_expired": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      valueCents: cents(),
    }),
  ),
  /** Le staff a annulé un bon disponible ; ses points sont recrédités à part. */
  "loyalty.voucher_cancelled": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      valueCents: cents(),
      pointsCost: count(),
      reason: z.string(),
    }),
  ),
  /**
   * Le reliquat d'un bon consommé (lot C) : un nouveau bon du même titulaire,
   * sans coût en points, qui garde la date limite de `parent`.
   */
  "loyalty.voucher_remainder_issued": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      parent: named("loyalty_voucher"),
      order: named("order"),
      valueCents: cents(),
      expiresAt: instant(),
    }),
  ),
  /**
   * Le reliquat d'un bon s'est éteint : sa date limite était passée quand la
   * commande est devenue définitive (plan des points, §11 bis B2). Le montant
   * dit ce qui s'est perdu, comme l'aurait fait l'expiration du bon inutilisé.
   */
  "loyalty.voucher_remainder_lapsed": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      order: named("order"),
      remainderCents: cents(),
    }),
  ),
  /**
   * Le bon d'une commande annulée par l'équipe est rendu au client (doc
   * `documentation/commandes/annulation/fusion-du-bon.md`, lot C3b) : tel quel (`returned`),
   * ou en refondant son reliquat `remainder` (`merged`). `valueCents` est ce
   * que le bon vaut de nouveau, jusqu'à `expiresAt` — sa date d'origine.
   */
  "loyalty.voucher_reinstated": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      voucher: named("loyalty_voucher"),
      remainder: named("loyalty_voucher").nullable(),
      order: named("order"),
      outcome: z.enum(["returned", "merged"]),
      valueCents: cents(),
      remainderCents: cents().nullable(),
      expiresAt: instant(),
    }),
  ),

  // Le lot de prélèvement figé (2026-10-05) — `collection.ts`.
  ...COLLECTION_FACTS,
  // Le prélèvement d'essai et nos établissements (2026-10-22) — `collection-test.ts`.
  ...COLLECTION_TEST_FACTS,
  /** Un remboursement Stripe qu'aucune commande ne porte (lot R1, A11). */
  ...PAYMENT_REFUND_FACTS,
  /** L'encaissement par carte et ses remboursements (plan M2, lot P1.b) — `card-payment.ts`. */
  ...CARD_PAYMENT_FACTS,
  /** Le référentiel de la facture libre — `manual-invoicing.ts`. */
  ...MANUAL_INVOICING_FACTS,
  /** Le devis libre — `manual-quotes.ts`. */
  ...MANUAL_QUOTE_FACTS,
  // Les ventes aux particuliers, enregistrées au solde.
  ...RETAIL_SALE_FACTS,
} as const satisfies JournalFactFamily;
