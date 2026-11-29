import { z } from "zod";

/**
 * **Les rattrapages de la comptabilité** — enregistrer après coup un geste
 * que l'équipe a oublié
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19 à 21). Le fait reste écrit par son propriétaire ; la comptabilité
 * porte le droit (`b2b_accounting_adjustments`), le motif, la clé
 * d'intention, la trace et la cloche.
 */

/**
 * Pourquoi le retrait n'a pas été enregistré à l'heure — une liste fermée,
 * que le taux de commandes sans rattrapage détaille. `other` exige un texte.
 */
export const HANDOVER_ADJUSTMENT_REASON_CODES = [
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
