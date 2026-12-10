import { JOURNAL_FACTS } from "@lfd/backoffice-contracts/journal-facts";
import type { TimelineCarrier } from "@lfd/contracts";

const ACTIVATED = "company.activated";

/**
 * Le principal qui a porté l'activation d'un site, lu dans la charge du fait
 * `company.activated` par son propre schéma.
 *
 * `undefined` pour tout autre type, pour un clic manuel, et pour une charge qui
 * ne passe pas le schéma : un vieux fait sans `mode` est un clic manuel, et une
 * ligne d'historique illisible ne doit pas faire tomber la fiche entière.
 */
export function activationCarrierOf(type: string, payload: unknown): TimelineCarrier | undefined {
  if (type !== ACTIVATED) {
    return undefined;
  }
  const parsed = JOURNAL_FACTS[ACTIVATED].payload.safeParse(payload);
  if (!parsed.success || parsed.data.mode !== "carried" || parsed.data.carriedBy === undefined) {
    return undefined;
  }
  return { id: parsed.data.carriedBy.id, name: parsed.data.carriedBy.name };
}
