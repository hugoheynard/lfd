import type { StaffDirectory } from "../../domain/ports/staff-directory.js";
import type { StaffTrace } from "../../domain/value-objects/staff-trace.js";

/**
 * La trace d'un agent, figée à l'instant du geste : l'id de fiche toujours,
 * le nom et le titre quand l'annuaire les connaît. Inconnu, ils restent vides
 * — on n'invente pas de nom.
 */
export async function staffTraceOf(
  directory: StaffDirectory,
  staffUserId: string,
): Promise<StaffTrace> {
  const agent = await directory.identify(staffUserId);
  return { staffUserId, name: agent?.name ?? "", role: agent?.role ?? "" };
}
