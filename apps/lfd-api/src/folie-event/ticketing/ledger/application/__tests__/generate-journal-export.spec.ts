import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  LedgerEntityNotFoundError,
  LedgerSettingsMissingError,
  NothingToJournalError,
} from "../../domain/ledger-errors.js";
import {
  GenerateJournalExportCommand,
  GenerateJournalExportHandler,
} from "../generate-journal-export.js";
import { JournalBacklog } from "../journal-backlog.js";
import { ListJournalExportsHandler, ListJournalExportsQuery } from "../list-journal-exports.js";
import {
  Cards,
  Codes,
  ENTITY,
  Exports,
  ExportsReader,
  Ledger,
  LedgerBase,
  Names,
  OTHER,
  PurchaseAccounts,
  Settings,
  Walls,
  ledgerPiece,
} from "./ledger-world.js";

class Ids extends IdGenerator {
  private count = 0;

  next(): string {
    this.count += 1;
    return `exp_${String(this.count)}`;
  }
}

function world() {
  const base = new LedgerBase();
  const clock = new FixedClock(new Date());
  const cards = new Cards(base);
  const backlog = new JournalBacklog(
    new Ledger(base),
    new ExportsReader(base),
    new Settings(base),
    new Codes(base),
    new PurchaseAccounts(base),
    cards,
  );
  const handler = new GenerateJournalExportHandler(
    new Walls(),
    new Names(),
    backlog,
    new Settings(base),
    new Exports(base),
    new DirectUnitOfWork(),
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    new Ids(),
    clock,
  );
  const list = new ListJournalExportsHandler(
    new Walls(),
    new Names(),
    backlog,
    new ExportsReader(base),
  );
  let intents = 0;
  const generate = (entity = ENTITY, key?: string) => {
    intents += 1;
    return handler.execute(
      new GenerateJournalExportCommand(entity, "staff_1", key ?? `intent_${String(intents)}`),
    );
  };
  return {
    base,
    cards,
    generate,
    list: () => list.execute(new ListJournalExportsQuery("staff_1")),
  };
}

const numbers = (base: LedgerBase) =>
  base.saved.map(({ pieces }) => pieces.map(({ number }) => number));

describe("GenerateJournalExportHandler — une pièce ne part qu'une fois", () => {
  it("prend tout le reste sous le verrou de la société, puis refuse un second fichier vide", async () => {
    const w = world();
    w.base.issued.push(
      ledgerPiece(),
      ledgerPiece({ id: "inv_2", number: "FE-ARC-000002", payerCompanyId: "pur_2" }),
    );

    await w.generate();
    await expect(w.generate()).rejects.toThrow(NothingToJournalError);

    expect(numbers(w.base)).toEqual([["FE-ARC-000001", "FE-ARC-000002"]]);
    expect(w.base.locks).toEqual([ENTITY, ENTITY]);
  });

  it("écrit le compte qui a encaissé, jamais celui d'une tentative refusée", async () => {
    const w = world();
    w.base.cardPayments.set("pur_1", [
      { account: "autre-compte", paid: false },
      { account: "folie-stripe", paid: true },
    ]);
    w.base.issued.push(
      ledgerPiece(),
      ledgerPiece({
        id: "inv_2",
        number: "FE-ARC-000002",
        payerCompanyId: "pur_2",
        settlement: { invoiceId: "inv_2", means: "none" },
      }),
    );

    await w.generate();
    const rows = (w.base.saved[0]?.csv ?? "").split("\r\n");

    expect(rows.filter((row) => row.endsWith(';"folie-stripe"'))).toHaveLength(3);
    expect(rows.filter((row) => row.endsWith(';""'))).toHaveLength(3);
    expect(rows.join()).not.toContain("autre-compte");
    // Une lecture pour tout le lot, et rien pour une pièce sans paiement.
    expect(w.cards.asked).toEqual([["pur_1"]]);
  });

  it("la même intention rejouée rend le même fichier sans en écrire un second", async () => {
    const w = world();
    w.base.issued.push(ledgerPiece());

    const first = await w.generate(ENTITY, "same");
    const again = await w.generate(ENTITY, "same");

    expect(again).toBe(first);
    expect(w.base.saved).toHaveLength(1);
  });

  it("une pièce retenue reste à exporter, les autres partent", async () => {
    const w = world();
    w.base.issued.push(
      ledgerPiece({
        id: "inv_2",
        number: "FE-ARC-000002",
        payerCompanyId: "pur_2",
        vatShares: [{ rate: 10, taxableBaseCents: 10_000, vatCents: 2_000 }],
      }),
      ledgerPiece(),
    );

    await w.generate();
    const [entity] = await w.list();

    expect(numbers(w.base)).toEqual([["FE-ARC-000001"]]);
    expect(entity?.blocked.map(({ number }) => number)).toEqual(["FE-ARC-000002"]);
    expect(entity?.blocked[0]?.reasons).toContain(
      "Réglez le compte de vente à 10 % dans les réglages du journal de Arcs.",
    );
  });

  it("l'avoir d'un second fichier suit le compte que sa facture a reçu dans le premier", async () => {
    const w = world();
    const business = {
      buyerKind: "one_off_business" as const,
      buyerSiren: "552100554",
      buyerName: "CHIRAC SAS",
    };
    w.base.issued.push(ledgerPiece(business));
    await w.generate();

    w.base.businessCodes.set("552100554", "FECHIRAC");
    w.base.issued.push(
      ledgerPiece({ ...business, id: "inv_2", number: "FE-ARC-000002", type: "381" }),
    );
    await w.generate();

    expect(w.base.saved.map(({ purchaseAccounts }) => purchaseAccounts)).toEqual([
      [{ purchaseId: "pur_1", account: "FEPRO" }],
      [],
    ]);
    expect(w.base.saved[1]?.csv).toContain('"FEPRO"');
    expect(w.base.saved[1]?.netTtcCents).toBe(-12_000);
  });

  it("refuse sans réglages, en nommant le geste", async () => {
    const w = world();
    w.base.issued.push(ledgerPiece());
    w.base.settings = null;

    await expect(w.generate()).rejects.toThrow(LedgerSettingsMissingError);
    expect(w.base.saved).toEqual([]);
  });

  it("une société hors du mur répond comme une inconnue", async () => {
    const w = world();
    await expect(w.generate(OTHER)).rejects.toThrow(LedgerEntityNotFoundError);
  });
});
