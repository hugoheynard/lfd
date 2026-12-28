import type { ActivityQuery } from "@lfd/backoffice-contracts";

/** Query : une page du journal d'activité, filtrée. */
export class ReadActivityJournalQuery {
  constructor(
    readonly filters: ActivityQuery,
    /** Qui lit : le journal ne lui montre que les faits de ses sociétés. */
    readonly readerStaffUserId: string,
  ) {}
}
