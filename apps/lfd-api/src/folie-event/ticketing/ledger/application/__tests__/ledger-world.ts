import {
  EntityLedger,
  type LedgerPiece,
} from "../../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/entity-names.js";
import { CompanyWalls, type CompanyWall } from "../../../../programme/channels/index.js";
import type { JournalExport, JournalExportState } from "../../domain/journal-export.js";
import type { LedgerSettingsState } from "../../domain/ledger-settings.js";
import { BusinessLedgerCodes } from "../../domain/ports/business-ledger-accounts.ports.js";
import {
  JournalExportRepository,
  JournalExportsReader,
  PurchaseLedgerAccounts,
  type JournalExportFile,
  type JournalExportRecord,
} from "../../domain/ports/journal-exports.ports.js";
import { LedgerSettingsReader } from "../../domain/ports/ledger-settings.ports.js";
import { SETTINGS } from "../../domain/__tests__/ledger-fixtures.js";

export const ENTITY = "le_arcs";
export const OTHER = "le_ailleurs";

/** Ce que la base tient, lu et écrit au même endroit par les doubles. */
export class LedgerBase {
  readonly issued: LedgerPiece[] = [];
  readonly saved: JournalExportState[] = [];
  readonly businessCodes = new Map<string, string>();
  settings: LedgerSettingsState | null = {
    ...SETTINGS,
    legalEntityId: ENTITY,
    journalLocked: false,
    updatedAt: new Date(0),
    updatedByStaffId: "staff_1",
  };
  locks: string[] = [];
}

export class Walls extends CompanyWalls {
  of(): Promise<CompanyWall> {
    return Promise.resolve({
      includes: (id: string) => id === ENTITY,
      legalEntityIds: [ENTITY],
    });
  }
}

export class Names extends EntityNames {
  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(ids.filter((id) => id === ENTITY).map((id) => [id, "Arcs"])));
  }
}

export class Ledger extends EntityLedger {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  idsByEntity(): Promise<ReadonlyMap<string, readonly string[]>> {
    return Promise.resolve(new Map([[ENTITY, this.base.issued.map((piece) => piece.id)]]));
  }

  pieces(ids: readonly string[]): Promise<readonly LedgerPiece[]> {
    return Promise.resolve(this.base.issued.filter((piece) => ids.includes(piece.id)));
  }
}

export class Exports extends JournalExportRepository {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  lock(legalEntityId: string): Promise<void> {
    this.base.locks.push(legalEntityId);
    return Promise.resolve();
  }

  nextRank(): Promise<number> {
    return Promise.resolve(this.base.saved.length + 1);
  }

  save(journalExport: JournalExport): Promise<void> {
    this.base.saved.push(journalExport.toState());
    return Promise.resolve();
  }
}

export class ExportsReader extends JournalExportsReader {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  exportedAmong(ids: readonly string[]): Promise<ReadonlySet<string>> {
    const gone = this.base.saved.flatMap(({ pieces }) => pieces.map((piece) => piece.invoiceId));
    return Promise.resolve(new Set(ids.filter((id) => gone.includes(id))));
  }

  list(): Promise<readonly JournalExportRecord[]> {
    return Promise.resolve(
      this.base.saved.map(({ csv: _csv, pieces, purchaseAccounts: _accounts, ...record }) => ({
        ...record,
        pieceCount: pieces.length,
      })),
    );
  }

  fileOf(exportId: string): Promise<JournalExportFile | null> {
    return Promise.resolve(this.base.saved.find((one) => one.id === exportId) ?? null);
  }
}

export class Settings extends LedgerSettingsReader {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  of(): Promise<LedgerSettingsState | null> {
    return Promise.resolve(this.base.settings);
  }
}

export class Codes extends BusinessLedgerCodes {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  of(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(this.base.businessCodes);
  }
}

export class PurchaseAccounts extends PurchaseLedgerAccounts {
  constructor(private readonly base: LedgerBase) {
    super();
  }

  of(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const fixed = this.base.saved.flatMap(({ purchaseAccounts }) => purchaseAccounts);
    return Promise.resolve(
      new Map(
        fixed
          .filter(({ purchaseId }) => ids.includes(purchaseId))
          .map(({ purchaseId, account }) => [purchaseId, account]),
      ),
    );
  }
}

/** Une pièce de billets émise par `invoicing`, à une particulière. */
export function ledgerPiece(overrides: Partial<LedgerPiece> = {}): LedgerPiece {
  return {
    id: "inv_1",
    number: "FE-ARC-000001",
    type: "380",
    issuedOn: "2026-12-02",
    payerCompanyId: "pur_1",
    buyerName: "Ana Lopez",
    buyerKind: "one_off_person",
    buyerSiren: null,
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    vatShares: [{ rate: 20, taxableBaseCents: 10_000, vatCents: 2_000 }],
    settlement: { invoiceId: "inv_1", means: "card_paid" },
    ...overrides,
  };
}
