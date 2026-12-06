import type { OrderDraftPayload } from "@lfd/contracts";

import {
  type UnroutedMissedColumn,
  UnroutedMissedColumns,
} from "../../../../../recurring/channels/commerce/index.js";
import { CompanyDisplayNamesReader } from "../../domain/ports/company-display-names.reader.js";
import {
  OrderDraftOpening,
  type OrderDraftOpeningOutcome,
} from "../../domain/ports/order-draft-opening.js";

/** Les colonnes à reprendre, écrites à la main ; garde chaque `from` demandé. */
export class FixedUnroutedColumns extends UnroutedMissedColumns {
  readonly asked: string[] = [];

  constructor(private readonly columns: readonly UnroutedMissedColumn[]) {
    super();
  }

  upcoming(from: string, limit: number): Promise<readonly UnroutedMissedColumn[]> {
    this.asked.push(from);
    return Promise.resolve(
      this.columns.filter((column) => column.serviceDay >= from).slice(0, limit),
    );
  }

  one(columnId: string, from: string): Promise<UnroutedMissedColumn | null> {
    this.asked.push(from);
    const found = this.columns.find(
      (column) => column.columnId === columnId && column.serviceDay >= from,
    );
    return Promise.resolve(found ?? null);
  }
}

/** Les noms de sociétés connus ; garde chaque lot demandé. */
export class FixedCompanyNames extends CompanyDisplayNamesReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly names: ReadonlyMap<string, string>) {
    super();
  }

  namesOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    this.asked.push(companyIds);
    return Promise.resolve(
      new Map(
        companyIds.flatMap((id) => {
          const name = this.names.get(id);
          return name === undefined ? [] : [[id, name] as const];
        }),
      ),
    );
  }
}

/** Les brouillons en mémoire, un par société, avec l'unicité de la table. */
export class InMemoryDraftOpening extends OrderDraftOpening {
  readonly drafts = new Map<
    string,
    { readonly payload: OrderDraftPayload; readonly savedByStaffId: string | null }
  >();

  open(
    companyId: string,
    payload: OrderDraftPayload,
    savedByStaffId: string,
  ): Promise<OrderDraftOpeningOutcome> {
    const taken = this.drafts.get(companyId);
    if (taken !== undefined) {
      return Promise.resolve({ kind: "taken", savedByStaffId: taken.savedByStaffId });
    }
    this.drafts.set(companyId, { payload, savedByStaffId });
    return Promise.resolve({
      kind: "opened",
      draft: { ...payload, companyId, savedAt: "", savedByStaffId },
    });
  }
}
