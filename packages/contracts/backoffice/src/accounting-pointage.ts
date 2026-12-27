import type { SeparateOrderView } from "./invoice-separation.js";
import { z } from "zod";

import type { AdjustmentDraftGesture } from "@lfd/contracts";
import type { InvoiceIssuanceBlockerView } from "./invoice-dossier.js";
import type { BillingRhythmKind } from "@lfd/contracts";

/**
 * **Le pointage avant facture** — la vue par clôture, le pointage des bons et
 * le réglage qui fait retenir la facture d'un payeur tant que ses bons ne
 * sont pas pointés
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Lecture sous `b2b_accounting_adjustments:read`,
 * pointage sous `:write` ; le réglage sous `b2b_accounting`.
 */

/** Une fenêtre ne liste pas plus de clôtures : au-delà, la réponse le dit (`truncated`). */
export const POINTAGE_MAX_CLOSURES = 12;

/** Un geste de pointage ne prend pas plus de bons : une transaction, un verrou. */
export const POINTAGE_MAX_ORDERS = 500;

/** La note d'un pointage tient en ces caractères. */
export const POINTAGE_NOTE_MAX = 500;

/**
 * Les écarts de v1 d'un bon — ceux que le dépôt sait lire (§ 27). Un bon qui
 * en porte un ne se pointe pas. `proposal_pending` : un rattrapage d'argent
 * proposé attend sa validation (§ 29, V2).
 */
export const POINTAGE_GAP_CODES = [
  "unsettled",
  "awaiting_remainder",
  "delivery_unknown",
  "inconsistent",
  "open_stop",
  "proposal_pending",
] as const;
export type PointageGapCode = (typeof POINTAGE_GAP_CODES)[number];

/**
 * Ce qui, sur un bon, retient la facture de son groupe — la part des
 * bloqueurs de l'émission que la vue sait dire bon par bon.
 */
export type PointageOrderBlockerCode =
  "order_not_pointed" | "order_unsettled" | "order_delivery_unknown" | "adjustment_pending";

/**
 * Le sort d'une facture à sa clôture : `will_leave`, elle partira si rien ne
 * bouge ; `retained`, un bloqueur la retient (à venir) ou l'a retenue
 * (passée, ses bons pas encore facturés) ; `resumed`, retenue à sa clôture,
 * ses bons ont été facturés depuis.
 */
export type PointageClosureVerdict = "will_leave" | "retained" | "resumed";

const daySchema = z.iso.date("date attendue au format AAAA-MM-JJ");

/**
 * `GET admin/accounting/adjustments/closures?entityId=&from=&to=` — les
 * clôtures de l'entité dont l'instant tombe dans `[from, to[` (jours de
 * Paris), au plus {@link POINTAGE_MAX_CLOSURES}.
 */
export const pointageClosuresQuerySchema = z
  .object({ entityId: z.string().min(1), from: daySchema, to: daySchema })
  .refine((query) => query.from < query.to, {
    path: ["to"],
    message: "La fin de la fenêtre doit suivre son début.",
  });
export type PointageClosuresQuery = z.infer<typeof pointageClosuresQuerySchema>;

/** `GET …/closures/:closesAt/companies/:companyId?entityId=` — l'entité qui facture. */
export const pointageClosurePayerQuerySchema = z.object({ entityId: z.string().min(1) });
export type PointageClosurePayerQuery = z.infer<typeof pointageClosurePayerQuerySchema>;

/** Une liste de commandes ne demande pas plus de pointages : une page de liste. */
export const LIVE_POINTAGES_MAX_ORDERS = 200;

/**
 * `GET admin/accounting/adjustments/pointages?orderIds=a,b,c` — les pointages
 * en cours de ces commandes, pour la colonne « Pointée » d'une liste.
 */
export const livePointagesQuerySchema = z.object({
  orderIds: z
    .string()
    .transform((raw) => raw.split(",").filter((id) => id !== ""))
    .pipe(z.array(z.string()).min(1).max(LIVE_POINTAGES_MAX_ORDERS)),
});
export type LivePointagesQuery = z.infer<typeof livePointagesQuerySchema>;

/** Les commandes demandées qui ont un pointage en cours ; les autres sont absentes. */
export interface LivePointagesView {
  readonly pointages: readonly {
    readonly orderId: string;
    /** ISO. */
    readonly pointedAt: string;
  }[];
}

/**
 * Le réglage « Le pointage retient la facture ». Ligne absente : `holds` faux
 * et `enabledFrom` `null` — rien n'est retenu.
 */
export interface PointageHoldView {
  readonly holds: boolean;
  /** ISO — le dernier allumage. Il ne borne rien : allumé, tout bon soldé se pointe. */
  readonly enabledFrom: string | null;
}

/** Une facture d'une clôture : un payeur × un mandat × un engagement, comme l'émission. */
export interface PointageClosureGroupView {
  readonly payerCompanyId: string;
  readonly payerName: string;
  /**
   * L'enseigne du payeur, lue à l'affichage ; `null` : aucune, ou une vue qui
   * ne la lit pas (le détail d'un payeur). `payerName` reste la raison
   * sociale, celle de la facture.
   */
  readonly payerTradeName?: string | null;
  /**
   * Les bons de la facture, chacun avec son pointage — servis aussi par la
   * liste des clôtures, qui les montre sous la ligne. Facultatif : un serveur
   * plus ancien ne les sert pas dans la liste.
   */
  readonly orders?: readonly PointageOrderView[];
  /**
   * Comment le payeur règle sur la période : `sepa_debit` (prélèvement),
   * `bank_transfer` (virement) ou `card_link` (carte, par le lien de la
   * facture). `null` : une facture reprise depuis, dont la
   * vue ne relit pas le moyen. Facultatif : un serveur plus ancien ne le sert pas.
   */
  readonly collectionMeans?: "sepa_debit" | "bank_transfer" | "card_link" | null;
  /** La RUM du mandat effectif du groupe ; `null` : aucun. */
  readonly mandateReference: string | null;
  /** Le numéro d'engagement du groupe (organisme public) ; `null` : aucun. */
  readonly budgetCommitmentNumber: string | null;
  /** La commande que cette facture porte à part ; absent : la facture habituelle du client. */
  readonly separateOrder?: SeparateOrderView;
  /** ISO — le début de la période du payeur close ici. */
  readonly periodStartsAt: string;
  /**
   * Les bons du groupe : ceux que sa facture prendrait et ceux qu'elle
   * signalerait hors facture — ou, retenue et passée, ceux qu'aucune facture
   * n'a encore pris.
   */
  readonly orderCount: number;
  /** Ceux qui retiennent la facture faute d'être pointés. */
  readonly toPointCount: number;
  /**
   * Le TTC de la facture si elle partait maintenant, par le calcul de
   * l'émission : indicatif, il bouge avec ses bons. `null` : reprise par une
   * autre facture. Absent d'une réponse d'avant ce champ.
   */
  readonly totalTtcCents?: number | null;
  readonly verdict: PointageClosureVerdict;
  /** Les bloqueurs portés par ses bons, sans doublon. */
  readonly orderBlockers: readonly PointageOrderBlockerCode[];
  /** Les manques du vendeur et de l'acheteur (`payerIssuanceBlockers`). */
  readonly payerBlockers: readonly InvoiceIssuanceBlockerView[];
  /** Le groupe partira en devis de période (payeur public, numéro sur le devis). */
  readonly periodQuote: boolean;
  /**
   * ISO — retenue : à émettre avant cet instant (le passage de la clôture
   * suivante du payeur), sinon ses livraisons partiront sur la facture
   * suivante. `null` hors d'une facture retenue.
   */
  readonly retainedUntil: string | null;
  /** `AAAA-MM-JJ` — reprise : le jour où ses bons ont été facturés. */
  readonly resumedOn: string | null;
  /** Le refus rangé à la clôture passée, en clair ; `null` sinon. */
  readonly retainedMessage: string | null;
}

/** Une clôture de l'entité : un instant où un groupe de payeurs reçoit sa facture. */
export interface PointageClosureView {
  /** ISO — minuit de Paris. */
  readonly closesAt: string;
  /** ISO — la veille à 23h55 : l'instant où la facture part. */
  readonly issuesAt: string;
  /** La facture de cette clôture est-elle déjà passée ? */
  readonly passed: boolean;
  /** Les rythmes qui clôturent ici. */
  readonly modes: readonly BillingRhythmKind[];
  readonly orderCount: number;
  readonly toPointCount: number;
  readonly retainedCount: number;
  readonly groups: readonly PointageClosureGroupView[];
  /**
   * Les commandes offertes remises dans la période de leur client à cette
   * clôture : affichées pour leurs gestes, jamais pointées ni facturées —
   * hors de `orderCount`, `toPointCount` et des factures. Absent : aucune
   * (ou un serveur plus ancien).
   */
  readonly offered?: readonly PointageOfferedOrderView[];
}

export interface PointageClosuresView {
  readonly entityId: string;
  readonly hold: PointageHoldView;
  readonly closures: readonly PointageClosureView[];
  /** La fenêtre comptait plus de {@link POINTAGE_MAX_CLOSURES} clôtures : la suite n'est pas listée. */
  readonly truncated: boolean;
}

/** Le pointage vivant d'un bon. */
export interface PointageMarkView {
  /** ISO. */
  readonly pointedAt: string;
  /** La fiche staff qui a pointé. */
  readonly pointedByStaffId: string;
  readonly note: string;
}

/** Un bon d'un payeur dans sa clôture. */
export interface PointageOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  /** La société qui a commandé — le site, pour un sous-compte. */
  readonly companyId: string;
  /**
   * La société qui a commandé, quand ce n'est pas le payeur — un sous-compte
   * dont la facture part chez son principal. Servie par la liste des
   * clôtures ; absente, ou `null` : le payeur lui-même.
   */
  readonly site?: { readonly tradeName: string | null; readonly legalName: string } | null;
  /** `AAAA-MM-JJ` ; `null` : aucune date de livraison. */
  readonly receivedOn: string | null;
  /** `AAAA-MM-JJ` ; `null` : pas soldé. */
  readonly settledOn: string | null;
  /** TTC en centimes, celui que la facture lit. */
  readonly totalCents: number;
  readonly gaps: readonly PointageGapCode[];
  /** Il retient la facture faute d'être pointé. */
  readonly heldForPointage: boolean;
  readonly pointage: PointageMarkView | null;
  /**
   * Un brouillon vivant est ouvert sur ce bon, pour un geste ou plus — lu par
   * la même lecture que le brouillon servi. Vaut `draftGestures.length > 0`.
   * Absent : `false`.
   */
  readonly hasDraft?: boolean;
  /**
   * Les gestes des brouillons vivants de ce bon, aux valeurs des
   * propositions, dans l'ordre de `ADJUSTMENT_DRAFT_GESTURES` ; `[]`
   * sans brouillon. Toujours servi : l'écran dit quel geste a un brouillon.
   */
  readonly draftGestures: readonly AdjustmentDraftGesture[];
}

/**
 * Une commande offerte au pointage, sous son client : la forme d'un bon
 * (`totalCents` à zéro, jamais pointée ni tenue de l'être, seul écart
 * possible `proposal_pending`), le payeur sous lequel elle se range et ce
 * qu'elle vaut.
 */
export interface PointageOfferedOrderView extends PointageOrderView {
  /** Le payeur du client : la société elle-même, ou le principal d'un site. */
  readonly payerCompanyId: string;
  readonly payerName: string;
  readonly payerTradeName: string | null;
  /** La valeur offerte gardée (`offered_total_cents`), TTC en centimes ; `null` : non gardée. */
  readonly offeredValueCents: number | null;
}

/** Une facture du payeur à cette clôture, et ses bons. */
export interface PointageClosurePayerGroupView extends PointageClosureGroupView {
  readonly orders: readonly PointageOrderView[];
}

export interface PointageClosurePayerView {
  readonly entityId: string;
  readonly closesAt: string;
  readonly issuesAt: string;
  readonly passed: boolean;
  readonly payerCompanyId: string;
  readonly hold: PointageHoldView;
  readonly groups: readonly PointageClosurePayerGroupView[];
}

/**
 * `POST …/closures/:closesAt/companies/:companyId/pointage` — pointer ces
 * bons, en un geste. Refusé EN ENTIER si l'un a un écart ; un bon déjà pointé
 * est ignoré. La borne du lot est jugée par la commande.
 */
export const pointOrdersPayloadSchema = z.strictObject({
  orderIds: z.array(z.string().min(1)).min(1),
  note: z.string().default(""),
});
export type PointOrdersPayload = z.infer<typeof pointOrdersPayloadSchema>;

/** `PUT admin/accounting/settings/pointage` — allumer ou éteindre le blocage. */
export const setPointageHoldPayloadSchema = z.strictObject({ holds: z.boolean() });
export type SetPointageHoldPayload = z.infer<typeof setPointageHoldPayloadSchema>;

/**
 * Le réglage « Validation à quatre yeux ». Allumé : un rattrapage d'argent
 * est proposé et attend une autre personne. Éteint : il s'applique par son
 * auteur, et le pointage relit le bon avant la facture. Ligne absente :
 * allumé.
 */
export interface AdjustmentFourEyesView {
  readonly enabled: boolean;
}

/**
 * `PUT admin/accounting/settings/four-eyes` — allumer ou éteindre la
 * validation à quatre yeux. Éteindre est refusé tant que le pointage ne
 * retient pas la facture.
 */
export const setAdjustmentFourEyesPayloadSchema = z.strictObject({ enabled: z.boolean() });
export type SetAdjustmentFourEyesPayload = z.infer<typeof setAdjustmentFourEyesPayloadSchema>;

/**
 * **La vue par jour du pointage** — un jour, c'est le jour de réception d'un
 * bon (`receivedOn`). Un jour est **entièrement pointé** quand chacun de ses
 * bons que la facture n'a pas encore pris porte un pointage vivant ; un bon
 * qui porte un écart compte « à pointer » (l'écart se règle d'abord). Un bon
 * déjà facturé n'a plus rien à pointer : un jour qui n'a que de ceux-là est
 * un jour sans rien à pointer, comme un jour sans bon.
 */
export type PointageDayStatus = "pointed" | "to_point";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "mois attendu au format AAAA-MM");

/** `GET admin/accounting/adjustments/days?entityId=&month=` — le calendrier d'un mois. */
export const pointageMonthQuerySchema = z.object({
  entityId: z.string().min(1),
  month: monthSchema,
});
export type PointageMonthQuery = z.infer<typeof pointageMonthQuerySchema>;

/**
 * Les bons d'un payeur reçus ce jour : l'écran recolore le calendrier sur les
 * seuls clients que cherche la recherche, sans relire le mois.
 */
export interface PointageDayPayerView {
  readonly payerCompanyId: string;
  /** La raison sociale. */
  readonly payerName: string;
  /** L'enseigne ; `null` : aucune. */
  readonly payerTradeName: string | null;
  readonly orderCount: number;
  readonly pointedCount: number;
}

/** Un jour du mois qui a des bons à pointer ou pointés. */
export interface PointageDayStatusView {
  /** `AAAA-MM-JJ` (Paris). */
  readonly day: string;
  readonly orderCount: number;
  readonly pointedCount: number;
  readonly status: PointageDayStatus;
  /** Les mêmes comptes, payeur par payeur. */
  readonly payers: readonly PointageDayPayerView[];
}

export interface PointageMonthView {
  readonly entityId: string;
  /** `AAAA-MM`. */
  readonly month: string;
  /** Les seuls jours qui ont des bons, dans l'ordre ; un jour absent n'a rien à pointer. */
  readonly days: readonly PointageDayStatusView[];
  /** La lecture a atteint sa borne de clôtures : des jours de la fin du mois peuvent manquer. */
  readonly truncated: boolean;
}

/** `GET admin/accounting/adjustments/day?entityId=&day=` — les bons d'un jour. */
export const pointageDayQuerySchema = z.object({ entityId: z.string().min(1), day: daySchema });
export type PointageDayQuery = z.infer<typeof pointageDayQuerySchema>;

/**
 * Les clôtures qui prendront les bons reçus ce jour-là, chacune réduite à ces
 * bons : même forme que la vue par clôture, comptes recalculés sur le jour ;
 * le verdict reste celui de la facture entière.
 */
export interface PointageDayView extends PointageClosuresView {
  /** `AAAA-MM-JJ`. */
  readonly day: string;
}
