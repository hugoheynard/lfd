import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { BusinessLedgerAccount } from "../../domain/business-ledger-account.js";
import {
  BusinessAccountAlreadyOpenError,
  BusinessAccountIsCommonError,
  LedgerEntityNotFoundError,
  LedgerJournalFrozenError,
} from "../../domain/ledger-errors.js";
import { LedgerSettings, type LedgerSettingsState } from "../../domain/ledger-settings.js";
import { BusinessLedgerAccountRepository } from "../../domain/ports/business-ledger-accounts.ports.js";
import {
  LedgerSettingsReader,
  LedgerSettingsRepository,
} from "../../domain/ports/ledger-settings.ports.js";
import { SETTINGS } from "../../domain/__tests__/ledger-fixtures.js";
import {
  OpenBusinessLedgerAccountCommand,
  OpenBusinessLedgerAccountHandler,
} from "../open-business-ledger-account.js";
import { SetLedgerSettingsCommand, SetLedgerSettingsHandler } from "../set-ledger-settings.js";
import { ENTITY, Names, OTHER, Walls } from "./ledger-world.js";

/** Les réglages gardés, lus et écrits au même endroit. */
class Stored extends LedgerSettingsRepository {
  state: LedgerSettingsState | null = null;

  load(): Promise<LedgerSettings | null> {
    return Promise.resolve(this.state === null ? null : LedgerSettings.restore(this.state));
  }

  save(settings: LedgerSettings): Promise<void> {
    this.state = settings.toState();
    return Promise.resolve();
  }
}

class StoredReader extends LedgerSettingsReader {
  constructor(private readonly stored: Stored) {
    super();
  }

  of(): Promise<LedgerSettingsState | null> {
    return Promise.resolve(this.stored.state);
  }
}

class Accounts extends BusinessLedgerAccountRepository {
  readonly opened: BusinessLedgerAccount[] = [];

  load(_entity: string, siren: string): Promise<BusinessLedgerAccount | null> {
    return Promise.resolve(this.opened.find((one) => one.toState().siren === siren) ?? null);
  }

  open(account: BusinessLedgerAccount): Promise<void> {
    this.opened.push(account);
    return Promise.resolve();
  }
}

function world() {
  const stored = new Stored();
  const accounts = new Accounts();
  const clock = new FixedClock(new Date());
  const set = new SetLedgerSettingsHandler(
    new Walls(),
    new Names(),
    stored,
    new DirectUnitOfWork(),
    clock,
  );
  const open = new OpenBusinessLedgerAccountHandler(
    new Walls(),
    new Names(),
    new StoredReader(stored),
    accounts,
    new DirectUnitOfWork(),
    clock,
  );
  return {
    stored,
    accounts,
    set: (draft = SETTINGS, entity = ENTITY) =>
      set.execute(new SetLedgerSettingsCommand(entity, draft, "staff_1")),
    open: (code: string) =>
      open.execute(new OpenBusinessLedgerAccountCommand(ENTITY, "552100554", code, "staff_1")),
  };
}

describe("SetLedgerSettingsHandler", () => {
  it("pose puis révise, et refuse un nouveau journal une fois un fichier généré", async () => {
    const w = world();
    await w.set();
    await w.set({ ...SETTINGS, journalCode: "VEFE2" });
    expect(w.stored.state?.journalCode).toBe("VEFE2");

    w.stored.state = { ...(w.stored.state ?? fail()), journalLocked: true };
    await expect(w.set({ ...SETTINGS, journalCode: "VEFE3" })).rejects.toThrow(
      LedgerJournalFrozenError,
    );
  });

  it("une société hors du mur répond comme une inconnue", async () => {
    await expect(world().set(SETTINGS, OTHER)).rejects.toThrow(LedgerEntityNotFoundError);
  });
});

describe("OpenBusinessLedgerAccountHandler", () => {
  it("ouvre une fois : le même code ne change rien, un autre est refusé", async () => {
    const w = world();
    await w.open("FECHIRAC");
    await w.open("FECHIRAC");
    await expect(w.open("FEAUTRE")).rejects.toThrow(BusinessAccountAlreadyOpenError);
    expect(w.accounts.opened).toHaveLength(1);
  });

  it("refuse un compte commun réglé pour la société", async () => {
    const w = world();
    await w.set({ ...SETTINGS, businessAccount: "FESOC" });
    await expect(w.open("FESOC")).rejects.toThrow(BusinessAccountIsCommonError);
  });
});

function fail(): never {
  throw new Error("réglages attendus");
}
