import type { DatabaseOperationsReport } from "@lfd/ops-contract";

import type { SchemaOpsCounter } from "../../platform/database/schema-ops.counter.js";

/**
 * Les modèles montrés sur la carte. Assez pour voir qui domine ; au-delà, la
 * liste noie les quelques tables qui font la facture.
 */
export const TOP_MODELS = 15;

/**
 * **Qui consomme la base** — la répartition du compteur d'opérations, par
 * schéma et par modèle, au régime observé depuis le démarrage de l'instance.
 *
 * `null` tant que le compteur n'a pas une seconde d'observation : un taux sur
 * moins que ça serait du bruit multiplié par soixante.
 */
export function databaseOperationsReport(
  counter: Pick<SchemaOpsCounter, "perMinute" | "modelsPerMinute" | "countingSince">,
): DatabaseOperationsReport | null {
  const since = counter.countingSince();
  const schemas = counter.perMinute();
  if (since === null || schemas.length === 0) {
    return null;
  }
  return {
    since: since.toISOString(),
    schemas: schemas.map((rate) => ({
      name: rate.schema,
      schema: rate.schema,
      operations: rate.operations,
      perMinute: rate.perMinute,
    })),
    models: counter.modelsPerMinute(TOP_MODELS).map((rate) => ({
      name: rate.model,
      schema: rate.schema,
      operations: rate.operations,
      perMinute: rate.perMinute,
    })),
  };
}
