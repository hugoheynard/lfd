import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";

import { freshIntent, INTENT_KEY } from "../intent-key.js";
import { routeKey, STAFF, type ReplayWorld, type ScenarioSet } from "./scenario.js";

const CONTROLLER = "invoicing/invoice/legacy-v1/conversion/http/admin-v1-conversion.controller.ts";
const BASE = "/admin/accounting/v1-conversion";

/**
 * Le 15 du mois courant à midi, heure de Paris : loin de toute fenêtre
 * d'émission du mensuel au 1er, quel que soit le jour où la suite tourne.
 */
function midMonth(world: ReplayWorld): void {
  const today = instantToLocal(world.clock.now()).day;
  const fifteenth = addDays(today.slice(0, 8) + "01", 14);
  const instant = localToInstant(fifteenth, "12:00");
  if (instant === null) {
    throw new TypeError(`${fifteenth} 12:00 n'existe pas à Paris`);
  }
  world.clock.set(instant);
}

/** La conversion des factures v1 (`plan-conversion-au-back-office.md`, § 4). */
export const V1_CONVERSION_SCENARIOS: ScenarioSet = {
  // Ouvrir : le rejeu ne rouvre pas et n'efface pas l'essai fait entre-temps.
  [routeKey(CONTROLLER, "open")]: (world) => {
    midMonth(world);
    return Promise.resolve({ sub: STAFF, path: `${BASE}/window` });
  },

  // Convertir, sur un corpus vide : le rejeu ne reconvertit rien.
  [routeKey(CONTROLLER, "convert")]: async (world) => {
    midMonth(world);
    const staff = world.ctx.asSub(STAFF);
    await staff.post(`${BASE}/window`).set(INTENT_KEY, freshIntent()).expect(204);
    await world.ctx.asSub(STAFF).post(`${BASE}/dry-runs`).expect(204);
    return { sub: STAFF, path: `${BASE}/conversions` };
  },
};
