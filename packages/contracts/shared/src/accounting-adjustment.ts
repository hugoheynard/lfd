import { z } from "zod";

import type { DeliveryStopOrderState } from "./delivery-doorstep.js";

/**
 * **Les rattrapages de la comptabilité** — enregistrer après coup un geste
 * que l'équipe a oublié
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Le fait reste écrit par son propriétaire ; la comptabilité
 * porte le droit (`b2b_accounting_adjustments`), le motif, la clé
 * d'intention, la trace et la cloche.
 */

/**
 * Pourquoi le retrait n'a pas été enregistré à l'heure — une liste fermée,
 * que le taux de commandes sans rattrapage détaille, dans l'ordre où l'écran
 * la propose : le cas le plus courant d'abord (décidé par Hugo le
 * 2026-11-30). `other` exige une précision ; les autres, non.
 */
export const HANDOVER_ADJUSTMENT_REASON_CODES = [
  "not_recorded_in_staff_app",
  "scan_missed",
  "driver_offline",
  "handed_without_counter",
  "other",
] as const;
export type HandoverAdjustmentReasonCode = (typeof HANDOVER_ADJUSTMENT_REASON_CODES)[number];

/**
 * Les libellés des motifs : la trace, l'attestation du retrait et la cloche
 * les écrivent en toutes lettres, suivis du texte saisi.
 */
export const HANDOVER_ADJUSTMENT_REASON_LABELS: Readonly<
  Record<HandoverAdjustmentReasonCode, string>
> = {
  not_recorded_in_staff_app: "Geste non réalisé sur l'application staff",
  scan_missed: "Scan raté",
  driver_offline: "Livreur sans réseau",
  handed_without_counter: "Remis sans passer au comptoir",
  other: "Autre",
};

/**
 * Le texte libre d'un motif. Le motif écrit sur l'attestation du retrait est
 * « libellé — texte » et tient dans ses 500 caractères : le plus long libellé
 * et le séparateur laissent ce reste-là.
 */
export const ADJUSTMENT_REASON_TEXT_MAX = 400;

/**
 * `POST admin/accounting/adjustments/orders/:orderId/handover` — « Enregistrer
 * le retrait », sous `b2b_accounting_adjustments:write`, une fois par
 * intention (`Idempotency-Key`).
 *
 * La forme seulement : le texte obligatoire pour `other`, l'heure ni future
 * ni antérieure à la passation sont tenus par le domaine. `handedOverAt`
 * absent ou `null` : l'heure n'est pas connue, le retrait est daté de
 * l'enregistrement et marqué « heure non connue ».
 *
 * Réponse `201` : `CreatedIdResponse` — l'id du rattrapage tracé.
 */
export const recordHandoverAdjustmentPayloadSchema = z.strictObject({
  reasonCode: z.enum(HANDOVER_ADJUSTMENT_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  handedOverAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export type RecordHandoverAdjustmentPayload = z.infer<typeof recordHandoverAdjustmentPayloadSchema>;

/**
 * Un lot de « Enregistrer le retrait » tient au plus ce nombre de commandes :
 * chaque commande a sa transaction, la borne tient la durée de la requête
 * (une cinquantaine de gestes en 10 à 15 s, loin de la coupure de la
 * passerelle). L'écran découpe une sélection plus large en appels successifs.
 */
export const HANDOVER_BATCH_MAX_ORDERS = 50;

/**
 * `POST admin/accounting/adjustments/handovers` — « Enregistrer le retrait »
 * de plusieurs commandes d'un coup, sous `b2b_accounting_adjustments:write`,
 * avec une clé d'intention pour l'appel (`Idempotency-Key`).
 *
 * Un seul motif et une seule heure pour le lot ; `handedOverAt` absent ou
 * `null` : chaque commande est reçue à son propre jour prévu, « heure non
 * connue ». Les doublons sont retirés par le serveur ; le lot vide ou trop
 * large est refusé par le domaine.
 *
 * Réponse `200` : {@link RecordHandoverBatchResponse}, même si toutes les
 * commandes sont refusées — le refus est dans le résultat de chacune.
 */
export const recordHandoverBatchPayloadSchema = z.strictObject({
  orderIds: z.array(z.string().min(1)).min(1).max(HANDOVER_BATCH_MAX_ORDERS),
  reasonCode: z.enum(HANDOVER_ADJUSTMENT_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
  handedOverAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export type RecordHandoverBatchPayload = z.infer<typeof recordHandoverBatchPayloadSchema>;

/**
 * Le sort d'une commande du lot :
 *
 * - `recorded` : enregistrée, elle quitte « À constater » ;
 * - `refused` : la règle l'a refusée, avec la phrase que le geste unitaire
 *   aurait montrée ;
 * - `in_flight` : un autre appel l'enregistre au même moment (double clic,
 *   appel relancé) — l'écran relit la table.
 */
export type RecordHandoverBatchResult =
  | { readonly orderId: string; readonly outcome: "recorded"; readonly adjustmentId: string }
  | { readonly orderId: string; readonly outcome: "refused"; readonly message: string }
  | { readonly orderId: string; readonly outcome: "in_flight" };

/** La réponse d'un lot : un résultat par commande, dans l'ordre reçu, sans doublon. */
export interface RecordHandoverBatchResponse {
  readonly results: readonly RecordHandoverBatchResult[];
}

/**
 * Ce qu'on constate d'un **arrêt resté ouvert** d'une tournée partie
 * (§ 13.2, R2, révisé au § 18) :
 *
 * - `handed_over` : la commande a bien été remise à la porte, sans que
 *   personne l'enregistre — le retrait l'atteste après coup, l'arrêt se clôt ;
 * - `already_handed_over` : la commande est déjà retirée (au comptoir) —
 *   l'arrêt se clôt seulement ;
 * - `brought_back` : la marchandise est revenue au dépôt — l'arrêt se clôt et
 *   la garde rentre au retrait ;
 * - `order_cancelled` : la commande a été annulée au commerce — l'arrêt se
 *   clôt, comme la clôture sans remise d'une commande annulée.
 */
export const STOP_ADJUSTMENT_OUTCOMES = [
  "handed_over",
  "already_handed_over",
  "brought_back",
  "order_cancelled",
] as const;
export type StopAdjustmentOutcome = (typeof STOP_ADJUSTMENT_OUTCOMES)[number];

/** Le motif d'un rattrapage : la même liste fermée pour tous les gestes. */
const adjustmentReasonFields = {
  reasonCode: z.enum(HANDOVER_ADJUSTMENT_REASON_CODES),
  reason: z.string().max(ADJUSTMENT_REASON_TEXT_MAX).default(""),
};

/**
 * `POST admin/accounting/adjustments/stops/:stopId` — « Constater l'arrêt »,
 * sous `b2b_accounting_adjustments:write`, une fois par intention
 * (`Idempotency-Key`).
 *
 * La forme seulement : l'heure ne se donne que pour une remise — une heure
 * sur une autre issue est refusée ici, elle ne voudrait rien dire. Absente
 * ou `null` : l'heure n'est pas connue, la remise est datée du départ de la
 * tournée et marquée « heure non connue » (§ 18, B2). Les bornes de l'heure
 * et le texte obligatoire pour `other` sont tenus par le domaine.
 *
 * Réponse `201` : `CreatedIdResponse` — l'id du rattrapage tracé.
 */
export const resolveStopAdjustmentPayloadSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("handed_over"),
    ...adjustmentReasonFields,
    handedOverAt: z.iso.datetime({ offset: true }).nullable().default(null),
  }),
  z.strictObject({ outcome: z.literal("already_handed_over"), ...adjustmentReasonFields }),
  z.strictObject({ outcome: z.literal("brought_back"), ...adjustmentReasonFields }),
  z.strictObject({ outcome: z.literal("order_cancelled"), ...adjustmentReasonFields }),
]);
export type ResolveStopAdjustmentPayload = z.infer<typeof resolveStopAdjustmentPayloadSchema>;

/** Une page d'arrêts ouverts tient dans cette taille ; au-delà, la demande est refusée. */
export const OPEN_STOPS_MAX_PAGE_SIZE = 100;
export const OPEN_STOPS_DEFAULT_PAGE_SIZE = 50;

/**
 * `GET admin/accounting/adjustments/open-stops?page=&pageSize=` — sous
 * `b2b_accounting_adjustments:read`. Une taille au-delà du plafond est un
 * refus, pas une page ramenée au plafond : l'écran croirait avoir tout lu.
 */
export const openStopsQuerySchema = z.object({
  /**
   * Le client cherché, dans le nom figé au départ de la tournée, sans casse.
   * Le total suit la recherche.
   */
  q: z.string().trim().min(1).max(100).optional(),
  /** À partir de 1. Une page au-delà du total rend une liste vide. */
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(OPEN_STOPS_MAX_PAGE_SIZE)
    .default(OPEN_STOPS_DEFAULT_PAGE_SIZE),
});
export type OpenStopsQuery = z.infer<typeof openStopsQuerySchema>;

/**
 * **Un arrêt resté ouvert** d'une tournée partie — rentrée, ou d'un jour
 * passé jamais rentrée : le critère de « Non remis », publié par la
 * livraison. Ce que l'onglet « Arrêts ouverts » montre pour décider l'issue.
 */
export interface OpenStopView {
  readonly stopId: string;
  readonly roundId: string;
  /** Le véhicule de la tournée, nom figé à l'ouverture. */
  readonly vehicleName: string;
  readonly passage: number;
  /** `AAAA-MM-JJ` — le jour de la tournée. */
  readonly serviceDay: string;
  /** ISO — le départ de la tournée : l'instant d'une remise dont l'heure n'est pas connue. */
  readonly departedAt: string;
  /** ISO, ou `null` : la tournée n'a jamais été déclarée rentrée. */
  readonly returnedAt: string | null;
  readonly orderId: string;
  /** Le numéro figé au départ ; `""` pour un arrêt parti sans instantané. */
  readonly orderNumber: string;
  /** Le client figé au départ ; `""` sans instantané. */
  readonly customerLabel: string;
  /** « 12 rue du Test, 73150 Val d'Isère » — l'adresse livrée figée au départ ; `""` sans elle. */
  readonly address: string;
  /**
   * Où en est la commande au commerce : `handed_over` — déjà retirée, au
   * comptoir par exemple (l'issue est alors « déjà remise ») ; `cancelled` —
   * annulée (l'issue est alors « commande annulée ») ; `open` — encore à
   * remettre.
   */
  readonly orderState: DeliveryStopOrderState;
}

/** Une page des arrêts ouverts, du jour de tournée le plus ancien au plus récent. */
export interface OpenStopsView {
  /** `AAAA-MM-JJ` — aujourd'hui à Paris : une tournée d'un jour ANTÉRIEUR jamais rentrée est listée. */
  readonly before: string;
  readonly stops: readonly OpenStopView[];
  /** Tous les arrêts ouverts, pas ceux de la page : le paginateur en tire le nombre de pages. */
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}
