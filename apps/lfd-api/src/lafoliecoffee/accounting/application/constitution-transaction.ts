import type { UnitOfWorkOptions } from "../../../platform/database/unit-of-work.js";
import { ConstitutionInterruptedError } from "../domain/errors/collection-sending-errors.js";

/**
 * Une clôture relit sous verrou TOUS les bons de sa période : le volume grandit
 * avec le mois, et dépasse les 5 s par défaut de Prisma dès un millier de bons.
 * Large, parce que les seules lignes tenues sont celles des bons à prélever.
 */
const CONSTITUTION_TIMEOUT_MS = 60_000;

/** La transaction de toute constitution de lot : préparer, refaire, automatisme. */
export const CONSTITUTION_TRANSACTION: UnitOfWorkOptions = {
  timeoutMs: CONSTITUTION_TIMEOUT_MS,
  onTimeout: () => new ConstitutionInterruptedError(),
};
