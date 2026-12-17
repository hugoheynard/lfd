import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { NamedChoice } from "../../../event/domain/ports/event.reader.js";
import type { RecurringEventSnapshot } from "../entities/recurring-event.js";

export interface RecurringEventRecord {
  readonly recurring: RecurringEventSnapshot;
  readonly venue: NamedChoice;
  /** Chaque thème cité, par la rotation ou par un jour. */
  readonly themes: ReadonlyMap<string, NamedChoice>;
}

/** La lecture, bornée aux sociétés de la personne. */
export abstract class RecurringEventReader {
  /** Le plus récent d'abord. */
  abstract list(
    filters: { readonly legalEntityId?: string | undefined },
    scope: CompanyScope,
  ): Promise<readonly RecurringEventRecord[]>;
  abstract one(id: string, scope: CompanyScope): Promise<RecurringEventRecord | null>;
}
