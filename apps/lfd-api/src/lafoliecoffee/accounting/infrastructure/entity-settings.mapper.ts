import type { EntityCollectionSettings as EntityCollectionSettingsRow } from "../../../platform/database/client/client.js";
import {
  type BankCollectionLimitsSnapshot,
  EntityCollectionSettings,
  type EntityCollectionSettingsSnapshot,
} from "../domain/entities/entity-collection-settings.js";

/** Ligne d'`entity_collection_settings` et ses plafonds → agrégat. */
export function toCollectionSettings(
  row: EntityCollectionSettingsRow,
  bankLimits: readonly BankCollectionLimitsSnapshot[],
): EntityCollectionSettings {
  return EntityCollectionSettings.reconstitute(row, bankLimits);
}

/** Agrégat → colonnes d'`entity_collection_settings`, sans la clé ni `version`. */
export function collectionSettingsColumns(
  snapshot: EntityCollectionSettingsSnapshot,
): Omit<EntityCollectionSettingsSnapshot, "legalEntityId" | "version"> {
  return {
    mandateContractDescription: snapshot.mandateContractDescription,
    mandatePaymentType: snapshot.mandatePaymentType,
    mandateScheme: snapshot.mandateScheme,
    preNotificationDays: snapshot.preNotificationDays,
    autoCollectionEnabled: snapshot.autoCollectionEnabled,
    autoCollectionDelayHours: snapshot.autoCollectionDelayHours,
    collectionDaysAfterClosure: snapshot.collectionDaysAfterClosure,
    depositCutoffBusinessDays: snapshot.depositCutoffBusinessDays,
    depositCutoffTime: snapshot.depositCutoffTime,
    procedureMode: snapshot.procedureMode,
  };
}

/** Ce qu'une ligne de plafonds rend à l'agrégat des réglages. */
export const BANK_LIMITS_SELECT = {
  scheme: true,
  perDebitCents: true,
  perRemittanceCents: true,
  monthlyCents: true,
} as const;
