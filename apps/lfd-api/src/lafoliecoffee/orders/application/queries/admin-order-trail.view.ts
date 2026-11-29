import type {
  AdminOrderActorView,
  AdminOrderTrailStepView,
  AdminOrderTrailView,
} from "@lfd/contracts";

import type {
  OrderActor,
  OrderTrail,
  OrderTrailStep,
} from "../../domain/ports/admin-order-author.reader.js";

/** Les fiches staff de la trace, pour une seule lecture de l'annuaire. */
export function trailStaffIdsOf(trail: OrderTrail): readonly (string | null)[] {
  return [trail.placedBy, ...trail.revisions.map((step) => step.by), trail.cancellation?.by]
    .filter((actor) => actor?.kind === "staff")
    .map((actor) => (actor?.kind === "staff" ? actor.staffId : null));
}

/** La trace telle que l'avancement la lit : un membre de l'équipe se dit par son nom d'annuaire. */
export function trailViewOf(
  trail: OrderTrail,
  staffName: (staffId: string | null) => string | null,
): AdminOrderTrailView {
  const actor = (by: OrderActor): AdminOrderActorView =>
    by.kind === "staff" ? { kind: "staff", name: staffName(by.staffId) } : by;
  const step = (one: OrderTrailStep): AdminOrderTrailStepView => ({
    at: one.at === null ? null : one.at.toISOString(),
    by: actor(one.by),
  });
  return {
    placedBy: actor(trail.placedBy),
    revisions: trail.revisions.map(step),
    cancellation: trail.cancellation === null ? null : step(trail.cancellation),
  };
}
