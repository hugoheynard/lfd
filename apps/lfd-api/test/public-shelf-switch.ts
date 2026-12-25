import type { InMemoryPublicShelf } from "../src/lafoliecoffee/catalog/application/__tests__/public-shelf-doubles.js";
import { PublicShelfFlagMemory } from "../src/lafoliecoffee/catalog/application/public-shelf-flag-memory.js";
import type { E2eContext } from "./e2e-harness.js";

/**
 * **Allume le rayon public d'une suite**, comme l'interrupteur : le drapeau du
 * double, puis l'oubli de ce que l'instance en avait retenu.
 *
 * Allumer le double seul ne suffit pas : une purge regroupée part d'un minuteur
 * que `reset()` n'attend pas, relit « éteint » après la remise à zéro, et cet
 * état se garde 5 s — la vitrine reste alors privée.
 */
export function lightPublicShelf(ctx: E2eContext, shelf: InMemoryPublicShelf): void {
  shelf.enabled = true;
  ctx.app.get(PublicShelfFlagMemory).forget();
}
