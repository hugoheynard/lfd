import type { ThirdPartyApp as ThirdPartyAppRow } from "../../../platform/database/client/client.js";
import type { ThirdPartyAppState } from "../domain/entities/third-party-app.js";

/** Une ligne de `public.third_party_apps`, en état du domaine. */
export function thirdPartyAppStateOf(row: ThirdPartyAppRow): ThirdPartyAppState {
  return {
    id: row.id,
    name: row.name,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    createdByStaffId: row.createdByStaffId,
  };
}

/** L'ordre de l'écran : par nom, sans casse ni accents. */
export function byAppName(left: ThirdPartyAppState, right: ThirdPartyAppState): number {
  return left.name.localeCompare(right.name, "fr", { sensitivity: "base" });
}
