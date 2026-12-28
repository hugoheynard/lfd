import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { EventStatus } from "../entities/event-lifecycle.js";
import type { EventSnapshot } from "../entities/event.js";

export interface EventFilters {
  readonly legalEntityId?: string | undefined;
  /** Absent : tous, sauf les archivés. */
  readonly status?: EventStatus | undefined;
  readonly number?: string | undefined;
  readonly recurringEventId?: string | undefined;
  /** Des séances qui commencent dans `[from, until[`. */
  readonly from?: Date | undefined;
  readonly until?: Date | undefined;
}

/** Le lieu ou le thème, lu en direct. */
export interface NamedChoice {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
}

export interface EventRecord {
  readonly event: EventSnapshot;
  readonly venue: (NamedChoice & { readonly maxAttendance: number }) | null;
  readonly theme: NamedChoice | null;
}

/** La lecture, bornée aux sociétés de la personne. */
export abstract class EventReader {
  /** Le plus proche d'abord ; ceux qui n'ont pas encore de séance en tête. */
  abstract list(filters: EventFilters, scope: CompanyScope): Promise<readonly EventRecord[]>;
  /** Toutes les dates d'un rendez-vous, écartées comprises. */
  abstract datesOf(recurringEventId: string, scope: CompanyScope): Promise<readonly EventRecord[]>;
  abstract one(id: string, scope: CompanyScope): Promise<EventRecord | null>;
}
