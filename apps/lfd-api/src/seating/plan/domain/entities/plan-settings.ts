import { InvalidGuestDeadlineError, UnknownSeatedCategoryError } from "../errors/plan-errors.js";

export interface PlanSettings {
  readonly seatedCategoryIds: readonly string[];
  readonly servesMeal: boolean;
  readonly guestDeadlineHours: number;
}

export const DEFAULT_GUEST_DEADLINE_HOURS = 48;
/** Trente jours. */
const MAX_GUEST_DEADLINE_HOURS = 720;

/**
 * @param known les catégories du sujet, et celles que le plan retient déjà : un
 *   tarif retiré de la vente depuis ne bloque pas l'enregistrement.
 * @throws {UnknownSeatedCategoryError}
 * @throws {InvalidGuestDeadlineError}
 */
export function checkedSettings(settings: PlanSettings, known: ReadonlySet<string>): PlanSettings {
  const { servesMeal, guestDeadlineHours } = settings;
  const seatedCategoryIds = [...new Set(settings.seatedCategoryIds)].sort();
  if (!seatedCategoryIds.every((id) => known.has(id))) {
    throw new UnknownSeatedCategoryError();
  }
  if (
    !Number.isSafeInteger(guestDeadlineHours) ||
    guestDeadlineHours < 0 ||
    guestDeadlineHours > MAX_GUEST_DEADLINE_HOURS
  ) {
    throw new InvalidGuestDeadlineError(MAX_GUEST_DEADLINE_HOURS);
  }
  return { seatedCategoryIds, servesMeal, guestDeadlineHours };
}

export function sameSettings(a: PlanSettings, b: PlanSettings): boolean {
  return (
    a.servesMeal === b.servesMeal &&
    a.guestDeadlineHours === b.guestDeadlineHours &&
    a.seatedCategoryIds.join("\n") === b.seatedCategoryIds.join("\n")
  );
}
