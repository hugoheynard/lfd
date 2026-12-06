import type { OccurrenceRefusalCause } from "../../../occurrence/domain/refusal-cause.js";

/**
 * La cause d'une colonne manquée parce que le client n'a jamais choisi son mode
 * et son heure (décidé par Hugo le 2026-12-06). Valeur écrite : elle ne se
 * renomme pas.
 */
export const NO_ROUTING_CAUSE = "no_routing";

/** La phrase qui l'accompagne, lue par le staff et par le client sur sa colonne. */
export const NO_ROUTING_REASON = "Mode et heure jamais choisis avant la fermeture du jour.";

/** Ce qui a empêché une colonne de devenir une commande : un refus de la passation, ou l'acheminement manquant. */
export type PlannedColumnCause = OccurrenceRefusalCause | typeof NO_ROUTING_CAUSE;
