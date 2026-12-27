import { instantToLocal } from "@lfd/contracts";

import { PlanClosedBeforeOrderCutoffError } from "../../../day/index.js";
import type { PlanArrestChoice } from "../entities/plan-arrest-setting.js";
import { closeDue, frenchDayLabel } from "./auto-close-round.js";
import type { PlanStop } from "../../../day/index.js";

/**
 * **Pas d'arrêt avant l'heure limite** (Hugo, 2026-10-21 —
 * `fournil/arret-du-plan.md` §4 Q1, §5).
 *
 * Le plan d'une journée s'arrête à partir de `closesAt` (`planClosesAt`), seul
 * ou à la main selon le mode ; un arrêt demandé plus tôt est refusé dans les
 * deux, quel qu'en soit l'auteur. Le même seuil
 * que le tour (`closeDue`) : l'arrêt automatique passe toujours. Sans heure
 * limite posée (`null`), rien ne l'arrête seul, et l'arrêt reste ouvert.
 *
 * Le refus nomme ce qui fixe l'arrêt — l'heure limite générale ou l'heure
 * du réassort (lot R3b, §13.4 point 3) — et le mode : « s'arrête tout seul »
 * serait faux en manuel.
 *
 * @throws {PlanClosedBeforeOrderCutoffError} `now` précède l'arrêt.
 */
export function refuseCloseBeforeCutoff(
  day: string,
  stop: PlanStop | null,
  now: Date,
  mode: PlanArrestChoice["mode"],
): void {
  if (stop === null || closeDue(stop.at, now)) {
    return;
  }
  const local = instantToLocal(stop.at);
  throw new PlanClosedBeforeOrderCutoffError(
    frenchDayLabel(day),
    `${frenchDayLabel(local.day)} à ${local.time}`,
    stop.cause,
    mode,
  );
}
