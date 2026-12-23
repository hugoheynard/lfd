import type { LedgerExportsView } from "@lfd/backoffice-contracts";

import {
  EntityLedger,
  type LedgerPiece,
} from "../../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedStaffAuthorDirectory } from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { LedgerAccount } from "../../../domain/entities/ledger-code-register.js";
import type { LedgerExport, LedgerExportState } from "../../../domain/entities/ledger-export.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import {
  LedgerExportAlreadyStartedError,
  LedgerExportBoundUnknownError,
  LedgerExportCodesMissingError,
  LedgerExportStartIncompleteError,
  LedgerExportStartMissingError,
  NothingToExportError,
} from "../../../domain/errors/ledger-export-errors.js";
import { InvoiceCardAccountsReader } from "../../../domain/ports/invoice-card-accounts.reader.js";
import { LedgerAccountsReader } from "../../../domain/ports/ledger-code-register.repository.js";
import {
  LedgerExportRepository,
  LedgerExportsReader,
  type LedgerExportRecord,
} from "../../../domain/ports/ledger-exports.js";
import {
  AccountingActivity,
  BTOB_SALES_ACTIVITY_ID,
  BTOC_SALES_ACTIVITY_ID,
} from "../../../manual-invoicing/domain/entities/accounting-activity.js";
import type { OneOffBuyerState } from "../../../manual-invoicing/domain/entities/one-off-buyer.js";
import { AccountingActivitiesReader } from "../../../manual-invoicing/domain/ports/accounting-activity.repository.js";
import { ManualInvoiceActivitiesReader } from "../../../manual-invoicing/domain/ports/manual-invoice-activities.js";
import { ManualInvoiceSettingsReader } from "../../../manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import { OneOffBuyersReader } from "../../../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import {
  defaultManualInvoiceSettings,
  type ManualInvoiceSettings,
} from "../../../manual-invoicing/domain/value-objects/manual-invoice-settings.js";
import {
  RetailLedgerReader,
  type RetailLedgerEntry,
} from "../../../retail-sales/domain/ports/retail-ledger.reader.js";
import { RetailSaleAmounts } from "../../../retail-sales/domain/value-objects/retail-sale-amounts.js";
import { ListLedgerExportsHandler } from "../../queries/list-ledger-exports.handler.js";
import { LedgerPending } from "../../ledger-pending.service.js";
import { GenerateLedgerExportCommand } from "../generate-ledger-export.command.js";
import { GenerateLedgerExportHandler } from "../generate-ledger-export.handler.js";

const ENTITY = "le_matrice";

class KnownEntities extends EntityNames {
  constructor(private readonly known: readonly string[]) {
    super();
  }

  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(ids.filter((id) => this.known.includes(id)).map((id) => [id, `Société ${id}`])),
    );
  }
}

/** Les pièces émises, dans l'ordre ; la suite en ajoute pour jouer une émission. */
class Ledger extends EntityLedger {
  readonly applications: string[] = [];

  constructor(readonly issued: LedgerPiece[]) {
    super();
  }

  idsByEntity(application: string): Promise<ReadonlyMap<string, readonly string[]>> {
    this.applications.push(application);
    return Promise.resolve(new Map([[ENTITY, this.issued.map((one) => one.id)]]));
  }

  pieces(ids: readonly string[]): Promise<readonly LedgerPiece[]> {
    return Promise.resolve(this.issued.filter((one) => ids.includes(one.id)));
  }
}

/** Les fichiers gardés, lus et écrits au même endroit, comme la base. */
class Exports extends LedgerExportRepository {
  readonly saved: LedgerExportState[] = [];
  locks = 0;

  lock(): Promise<void> {
    this.locks += 1;
    return Promise.resolve();
  }

  nextRank(): Promise<number> {
    return Promise.resolve(this.saved.length + 1);
  }

  save(ledgerExport: LedgerExport): Promise<void> {
    this.saved.push(ledgerExport.toState());
    return Promise.resolve();
  }
}

class ExportsReader extends LedgerExportsReader {
  constructor(private readonly exports: Exports) {
    super();
  }

  exportedInvoiceIds(): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(this.exports.saved.flatMap(({ pieces }) => pieces.map((one) => one.invoiceId))),
    );
  }

  startedEntityIds(): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set(this.exports.saved.map(({ legalEntityId }) => legalEntityId)));
  }

  all(): Promise<readonly LedgerExportRecord[]> {
    return Promise.resolve([]);
  }

  fileOf(): Promise<null> {
    return Promise.resolve(null);
  }
}

/** Les ventes et mouvements, moins ceux déjà partis, comme la base. */
class Retail extends RetailLedgerReader {
  constructor(
    readonly recorded: RetailLedgerEntry[],
    private readonly exports: Exports,
  ) {
    super();
  }

  pending(): Promise<readonly RetailLedgerEntry[]> {
    const gone = new Set(
      this.exports.saved.flatMap(({ retailEntries }) => retailEntries.map((one) => one.entryId)),
    );
    return Promise.resolve(this.recorded.filter((one) => !gone.has(one.id)));
  }
}

/** Chaque lot demandé est retenu : le canal se lit en une fois. */
class CardAccounts extends InvoiceCardAccountsReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly known: ReadonlyMap<string, readonly string[]>) {
    super();
  }

  accountsOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    this.asked.push(ids);
    return Promise.resolve(new Map([...this.known].filter(([id]) => ids.includes(id))));
  }
}

class Ids extends IdGenerator {
  private count = 0;

  next(): string {
    this.count += 1;
    return `export_${String(this.count)}`;
  }
}

class FrozenCodes extends LedgerAccountsReader {
  all(): Promise<readonly LedgerAccount[]> {
    return Promise.resolve([
      {
        payerCompanyId: "co_chirac",
        payerKind: "company",
        legalName: "JACQUES CHIRAC SAS",
        siren: "552100554",
        code: "CCHIRAC",
      },
    ]);
  }
}

const SEED_DAY = "2000-01-01";
const EVENTS_ACTIVITY = "events";

/** « BTOB - ventes PF », comme la migration la sème, et une activité d'événements datée. */
const ACTIVITIES = [
  AccountingActivity.restore({
    id: BTOB_SALES_ACTIVITY_ID,
    name: "BTOB - ventes PF",
    accounts: [
      { ratePercent: 20, effectiveFrom: SEED_DAY, account: "701400" },
      { ratePercent: 10, effectiveFrom: SEED_DAY, account: "701401" },
      { ratePercent: 5.5, effectiveFrom: SEED_DAY, account: "701402" },
    ],
  }),
  AccountingActivity.restore({
    id: EVENTS_ACTIVITY,
    name: "Événements",
    accounts: [
      { ratePercent: 20, effectiveFrom: SEED_DAY, account: "706100" },
      { ratePercent: 20, effectiveFrom: "2026-03-10", account: "706200" },
    ],
  }),
  AccountingActivity.restore({
    id: BTOC_SALES_ACTIVITY_ID,
    name: "BTOC - ventes PF",
    accounts: [
      { ratePercent: 20, effectiveFrom: SEED_DAY, account: "701410" },
      { ratePercent: 10, effectiveFrom: SEED_DAY, account: "701411" },
      { ratePercent: 5.5, effectiveFrom: SEED_DAY, account: "701412" },
    ],
  }),
];

class Activities extends AccountingActivitiesReader {
  all(): Promise<readonly AccountingActivity[]> {
    return Promise.resolve(ACTIVITIES);
  }

  byIds(ids: readonly string[]): Promise<readonly AccountingActivity[]> {
    return Promise.resolve(ACTIVITIES.filter((activity) => ids.includes(activity.id)));
  }
}

class PieceActivities extends ManualInvoiceActivitiesReader {
  constructor(private readonly byPiece: ReadonlyMap<string, string>) {
    super();
  }

  activitiesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map([...this.byPiece].filter(([invoiceId]) => ids.includes(invoiceId))),
    );
  }
}

class OneOffs extends OneOffBuyersReader {
  constructor(private readonly buyers: readonly OneOffBuyerState[]) {
    super();
  }

  byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]> {
    return Promise.resolve(this.buyers.filter((buyer) => ids.includes(buyer.id)));
  }
}

class Settings extends ManualInvoiceSettingsReader {
  constructor(private readonly sundryCode: string | null) {
    super();
  }

  of(legalEntityId: string): Promise<ManualInvoiceSettings> {
    return Promise.resolve({
      ...defaultManualInvoiceSettings(legalEntityId),
      sundryCustomersLedgerCode: this.sundryCode,
    });
  }
}

/** Un particulier « clients divers ». */
function commonPerson(id: string): OneOffBuyerState {
  return {
    id,
    kind: "person",
    name: "Jeanne Martin",
    legalForm: null,
    siren: null,
    vatNumber: null,
    addressLines: ["3 rue des Lilas", "73000 Chambéry"],
    countryCode: "FR",
    email: null,
    legalEntityId: ENTITY,
    ledgerChoice: "common",
    createdAt: new Date(0),
    createdByStaffId: "staff",
  };
}

interface Manual {
  readonly pieceActivities?: ReadonlyMap<string, string>;
  readonly oneOffs?: readonly OneOffBuyerState[];
  readonly sundryCode?: string | null;
  readonly retail?: readonly RetailLedgerEntry[];
  readonly cardAccounts?: ReadonlyMap<string, readonly string[]>;
}

/** 21,00 € à 5,5 %, encaissés chez Stripe. */
function retailEntry(overrides: Partial<RetailLedgerEntry> = {}): RetailLedgerEntry {
  return {
    id: "sale_1",
    saleId: "sale_1",
    kind: "retail_sale",
    legalEntityId: ENTITY,
    orderNumber: "CMD-1",
    day: "2026-03-05",
    amounts: RetailSaleAmounts.of([{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }]),
    paymentAccounts: ["lfc-stripe"],
    ...overrides,
  };
}

const REFUND = retailEntry({ id: "mv_1", kind: "refund", day: "2026-03-08" });
const CANCELLATION = retailEntry({ id: "mv_2", kind: "cancellation", day: "2026-03-09" });

function piece(overrides: Partial<LedgerPiece> = {}): LedgerPiece {
  return {
    id: "inv_1",
    number: "FA-2026-000001",
    type: "380",
    issuedOn: "2026-03-02",
    payerCompanyId: "co_chirac",
    buyerName: "JACQUES CHIRAC SAS",
    buyerKind: "company",
    buyerSiren: "123456789",
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    vatShares: [{ rate: 20, taxableBaseCents: 10_000, vatCents: 2_000 }],
    settlement: { invoiceId: overrides.id ?? "inv_1", means: "bank_transfer" },
    ...overrides,
  };
}

interface World {
  readonly ledger: Ledger;
  readonly exports: Exports;
  readonly events: RecordingPublisher;
  readonly retail: Retail;
  readonly cards: CardAccounts;
  readonly view: () => Promise<LedgerExportsView>;
  /** Une intention neuve à chaque appel, sauf clé donnée. */
  readonly generate: (upTo?: string | null, intentKey?: string) => Promise<string>;
  readonly csv: () => string;
}

function world(pieces: readonly LedgerPiece[], known = [ENTITY], manual: Manual = {}): World {
  const ledger = new Ledger([...pieces]);
  const exports = new Exports();
  const events = new RecordingPublisher();
  const clock = new FixedClock(new Date("2026-12-31T23:30:00.000Z"));
  const retail = new Retail([...(manual.retail ?? [])], exports);
  const cards = new CardAccounts(manual.cardAccounts ?? new Map());
  const pending = new LedgerPending(
    ledger,
    new ExportsReader(exports),
    new FrozenCodes(),
    new PieceActivities(manual.pieceActivities ?? new Map()),
    new Activities(),
    new OneOffs(manual.oneOffs ?? []),
    new Settings(manual.sundryCode ?? null),
    retail,
    cards,
  );
  const handler = new GenerateLedgerExportHandler(
    new KnownEntities(known),
    pending,
    exports,
    events,
    new DirectUnitOfWork(),
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    new Ids(),
    clock,
  );
  let intents = 0;
  return {
    ledger,
    exports,
    events,
    retail,
    cards,
    view: () =>
      new ListLedgerExportsHandler(
        pending,
        new ExportsReader(exports),
        new KnownEntities(known),
        new FixedStaffAuthorDirectory(),
      ).execute(),
    generate: (upTo = null, intentKey) => {
      intents += 1;
      return handler.execute(
        new GenerateLedgerExportCommand(
          ENTITY,
          upTo,
          "staff_1",
          intentKey ?? `intent_${String(intents)}`,
        ),
      );
    },
    csv: () => exports.saved.at(-1)?.csv ?? "",
  };
}

const numbersOf = (w: World): readonly (readonly string[])[] =>
  w.exports.saved.map(({ pieces }) => pieces.map((one) => one.number));

const FIRST = piece({ id: "inv_1", number: "FA-000001" });
const SECOND = piece({ id: "inv_2", number: "FA-000002" });
const THIRD = piece({ id: "inv_3", number: "FA-000003" });

describe("GenerateLedgerExportHandler — une pièce ne part qu'une fois", () => {
  it("arrête le premier fichier à la pièce choisie, puis prend tout le reste", async () => {
    const w = world([FIRST, SECOND, THIRD]);

    await w.generate("FA-000002");
    await w.generate();

    expect(numbersOf(w)).toEqual([["FA-000001", "FA-000002"], ["FA-000003"]]);
    expect(w.exports.locks).toBe(2);
  });

  it("nomme le fichier par son numéro unique, sa première et sa dernière pièce, à l'heure de Paris", async () => {
    const w = world([FIRST, SECOND, THIRD]);

    await w.generate("FA-000002");
    await w.generate();

    expect(w.exports.saved.map(({ fileName }) => fileName)).toEqual([
      "VE3-2027-0001_FA-000001_FA-000002.csv",
      "VE3-2027-0002_FA-000003_FA-000003.csv",
    ]);
  });

  it("refuse un fichier vide quand tout est parti", async () => {
    const w = world([FIRST]);
    await w.generate("FA-000001");

    await expect(w.generate()).rejects.toBeInstanceOf(NothingToExportError);
    expect(w.exports.saved).toHaveLength(1);
  });

  it("rend le même fichier à un double clic", async () => {
    const w = world([FIRST]);

    const ids = [await w.generate("FA-000001", "même"), await w.generate("FA-000001", "même")];

    expect(ids).toEqual(["export_1", "export_1"]);
    expect(w.exports.saved).toHaveLength(1);
  });

  it("rattrape une pièce dont la date est antérieure au dernier fichier", async () => {
    const w = world([FIRST]);
    await w.generate("FA-000001");
    w.ledger.issued.push(piece({ id: "inv_late", number: "FA-000002", issuedOn: "2026-01-01" }));

    await w.generate();

    expect(numbersOf(w).at(-1)).toEqual(["FA-000002"]);
  });

  // Régression : un code oublié laissait partir les autres pièces, en deux fichiers.
  it("n'exporte rien tant qu'un client n'a pas de code, et le nomme", async () => {
    const orphan = piece({ ...SECOND, payerCompanyId: "co_neuf", buyerName: "LE NEUF" });
    const w = world([FIRST, orphan, THIRD]);
    await w.generate("FA-000001");

    const refusal = w.generate();
    await expect(refusal).rejects.toBeInstanceOf(LedgerExportCodesMissingError);
    await expect(refusal).rejects.toThrow(/FA-000002.*LE NEUF/u);
    expect(w.exports.saved).toHaveLength(1);

    // Son client reçoit un code : tout part ensemble.
    w.ledger.issued[1] = SECOND;
    await w.generate();
    expect(numbersOf(w).at(-1)).toEqual(["FA-000002", "FA-000003"]);
  });

  it("n'exporte rien tant que « clients divers » n'a pas de code", async () => {
    const person = piece({ ...SECOND, payerCompanyId: "oneoff_1", buyerName: "Jeanne Martin" });
    const w = world([FIRST, person, THIRD], [ENTITY], { oneOffs: [commonPerson("oneoff_1")] });
    await w.generate("FA-000001");

    await expect(w.generate()).rejects.toBeInstanceOf(LedgerExportCodesMissingError);
  });

  it("laisse à exporter une pièce au taux sans compte, sans arrêter les autres", async () => {
    const unknownRate = piece({
      ...SECOND,
      vatShares: [{ rate: 2.1, taxableBaseCents: 10_000, vatCents: 2_000 }],
    });
    const w = world([FIRST, unknownRate, THIRD]);
    await w.generate("FA-000001");

    await w.generate();

    expect(numbersOf(w).at(-1)).toEqual(["FA-000003"]);
  });

  it("compte un avoir en négatif, et le trace au journal de la société", async () => {
    const w = world([
      FIRST,
      piece({
        id: "inv_2",
        number: "FA-000002",
        type: "381",
        totalHtCents: 1_000,
        totalVatCents: 200,
        totalTtcCents: 1_200,
        vatShares: [{ rate: 20, taxableBaseCents: 1_000, vatCents: 200 }],
      }),
    ]);

    await w.generate("FA-000002");

    expect(w.exports.saved[0]?.netTtcCents).toBe(10_800);
    expect(w.csv().split("\r\n").slice(1, -1)).toEqual([
      `"VE3";"02/03/2026";"FA-000001";"CCHIRAC";"JACQUES CHIRAC SAS";120,00;;"virement"`,
      `"VE3";"02/03/2026";"FA-000001";"701400";"JACQUES CHIRAC SAS";;100,00;"virement"`,
      `"VE3";"02/03/2026";"FA-000001";"445700";"JACQUES CHIRAC SAS";;20,00;"virement"`,
      `"VE3";"02/03/2026";"FA-000002";"CCHIRAC";"JACQUES CHIRAC SAS";;12,00;"virement"`,
      `"VE3";"02/03/2026";"FA-000002";"701400";"JACQUES CHIRAC SAS";10,00;;"virement"`,
      `"VE3";"02/03/2026";"FA-000002";"445700";"JACQUES CHIRAC SAS";2,00;;"virement"`,
    ]);
    expect(w.events.published).toHaveLength(1);
    expect(w.ledger.applications).toEqual(["lafoliecoffee"]);
  });
});

describe("GenerateLedgerExportHandler — le premier fichier d'une société", () => {
  it("demande où il s'arrête", async () => {
    await expect(world([FIRST]).generate()).rejects.toBeInstanceOf(LedgerExportStartMissingError);
  });

  it("refuse une pièce qui n'est pas à exporter", async () => {
    await expect(world([FIRST]).generate("FA-999999")).rejects.toBeInstanceOf(
      LedgerExportBoundUnknownError,
    );
  });

  it("refuse une borne quand un premier fichier existe déjà", async () => {
    const w = world([FIRST, SECOND]);
    await w.generate("FA-000001");

    await expect(w.generate("FA-000002")).rejects.toBeInstanceOf(LedgerExportAlreadyStartedError);
  });

  it("doit être complet : une pièce retenue en sortirait, et repartirait en double", async () => {
    const orphan = piece({ ...FIRST, payerCompanyId: "co_neuf", buyerName: "LE NEUF" });
    const w = world([orphan, SECOND]);

    await expect(w.generate("FA-000002")).rejects.toBeInstanceOf(LedgerExportStartIncompleteError);
    expect(w.exports.saved).toEqual([]);
  });

  it("refuse une société inconnue par un 404 nommé", async () => {
    await expect(world([FIRST], []).generate("FA-000001")).rejects.toBeInstanceOf(
      LegalEntityNotFoundError,
    );
  });
});

describe("GenerateLedgerExportHandler — les comptes", () => {
  it("garde le code figé d'un client dont la raison sociale a changé", async () => {
    const w = world([piece({ ...FIRST, buyerName: "CHIRAC ET FILS" })]);

    await w.generate("FA-000001");

    expect(w.csv()).toContain('"CCHIRAC";"CHIRAC ET FILS"');
  });

  it("passe une pièce libre aux comptes de son activité, en vigueur à son jour d'émission", async () => {
    const w = world(
      [
        piece({ id: "inv_old", number: "FA-000001", issuedOn: "2026-03-09" }),
        piece({ id: "inv_new", number: "FA-000002", issuedOn: "2026-03-10" }),
        THIRD,
      ],
      [ENTITY],
      {
        pieceActivities: new Map([
          ["inv_old", EVENTS_ACTIVITY],
          ["inv_new", EVENTS_ACTIVITY],
        ]),
      },
    );

    await w.generate("FA-000003");

    expect(w.csv()).toContain(`"FA-000001";"706100"`);
    expect(w.csv()).toContain(`"FA-000002";"706200"`);
    // Une pièce absente de `manual_invoice` est une pièce de bons.
    expect(w.csv()).toContain(`"FA-000003";"701400"`);
  });

  it("retient une pièce dont le taux n'a pas de compte dans son activité", async () => {
    const w = world(
      [piece({ ...FIRST, vatShares: [{ rate: 10, taxableBaseCents: 10_000, vatCents: 2_000 }] })],
      [ENTITY],
      { pieceActivities: new Map([["inv_1", EVENTS_ACTIVITY]]) },
    );

    await expect(w.generate("FA-000001")).rejects.toBeInstanceOf(LedgerExportStartIncompleteError);
  });

  it("écrit un ponctuel « clients divers » au code commun, et le retient sans ce code", async () => {
    const person = piece({ ...FIRST, payerCompanyId: "oneoff_1", buyerName: "Jeanne Martin" });
    const oneOffs = [commonPerson("oneoff_1")];
    const coded = world([person], [ENTITY], { oneOffs, sundryCode: "CDIVERS" });

    await coded.generate("FA-000001");

    expect(coded.csv()).toContain(`"CDIVERS";"Jeanne Martin";120,00;`);
    await expect(
      world([person], [ENTITY], { oneOffs, sundryCode: null }).generate("FA-000001"),
    ).rejects.toBeInstanceOf(LedgerExportStartIncompleteError);
  });
});

describe("GenerateLedgerExportHandler — les ventes aux particuliers", () => {
  const rowsOf = (w: World): readonly string[] => w.csv().split("\r\n").slice(1, -1);

  it("suivent les pièces, une écriture par vente et par mouvement, une seule fois", async () => {
    const w = world([FIRST, SECOND], [ENTITY], { retail: [retailEntry(), REFUND, CANCELLATION] });
    await w.generate("FA-000001");
    await w.generate();

    expect(rowsOf(w).slice(3)).toEqual([
      `"VE3";"05/03/2026";"CMD-1";"CLFCCLIENPART";"Particulier CMD-1";21,00;;"stripe_lfc"`,
      `"VE3";"05/03/2026";"CMD-1";"701412";"Particulier CMD-1";;19,90;"stripe_lfc"`,
      `"VE3";"05/03/2026";"CMD-1";"445702";"Particulier CMD-1";;1,10;"stripe_lfc"`,
      `"VE3";"08/03/2026";"CMD-1";"CLFCCLIENPART";"Particulier CMD-1 remboursement";;21,00;"stripe_lfc"`,
      `"VE3";"08/03/2026";"CMD-1";"701412";"Particulier CMD-1 remboursement";19,90;;"stripe_lfc"`,
      `"VE3";"08/03/2026";"CMD-1";"445702";"Particulier CMD-1 remboursement";1,10;;"stripe_lfc"`,
      `"VE3";"09/03/2026";"CMD-1";"CLFCCLIENPART";"Particulier CMD-1 remboursement annulé";21,00;;"stripe_lfc"`,
      `"VE3";"09/03/2026";"CMD-1";"701412";"Particulier CMD-1 remboursement annulé";;19,90;"stripe_lfc"`,
      `"VE3";"09/03/2026";"CMD-1";"445702";"Particulier CMD-1 remboursement annulé";;1,10;"stripe_lfc"`,
    ]);
    expect(w.exports.saved.at(-1)).toMatchObject({
      pieceCount: 4,
      netTtcCents: 12_000 + 2_100,
      firstNumber: "FA-000002",
      lastNumber: "CMD-1",
      fileName: "VE3-2027-0002_FA-000002_CMD-1.csv",
    });
    await expect(w.generate()).rejects.toBeInstanceOf(NothingToExportError);
  });

  it("n'entrent pas dans le premier fichier, et attendent le suivant", async () => {
    const w = world([FIRST], [ENTITY], { retail: [retailEntry()] });
    await w.generate("FA-000001");
    expect(w.exports.saved[0]).toMatchObject({ pieceCount: 1, retailEntries: [] });

    await w.generate();
    expect(w.exports.saved[1]).toMatchObject({
      pieceCount: 1,
      firstNumber: "CMD-1",
      lastNumber: "CMD-1",
      pieces: [],
    });
  });

  it("montrent leur société quand elle n'a plus aucune pièce émise à lire", async () => {
    const w = world([FIRST], [ENTITY], { retail: [retailEntry()] });
    await w.generate("FA-000001");
    w.ledger.issued.splice(0);

    expect((await w.view()).entities).toEqual([
      expect.objectContaining({ legalEntityId: ENTITY, readyCount: 1, startChoices: null }),
    ]);
  });

  it("retiennent la seule vente au taux sans compte, nommée, et ses mouvements avec elle", async () => {
    const amounts = RetailSaleAmounts.of([
      { rate: 2.1, htCents: 100, vatCents: 2, ttcCents: 102 },
      { rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 },
    ]);
    const held = retailEntry({ id: "sale_2", saleId: "sale_2", orderNumber: "CMD-2", amounts });
    // Ce remboursement-là n'a que des taux connus : seul, il partirait sans sa vente.
    const itsRefund = retailEntry({
      id: "mv_9",
      saleId: "sale_2",
      orderNumber: "CMD-2",
      kind: "refund",
    });
    const w = world([FIRST], [ENTITY], { retail: [held, retailEntry(), itsRefund] });
    await w.generate("FA-000001");
    const [entity] = (await w.view()).entities;
    expect(entity?.readyCount).toBe(1);
    expect(entity?.blocked.map(({ number }) => number)).toEqual(["CMD-2", "CMD-2"]);
    expect(entity?.blocked[0]?.message).toMatch(/CMD-2.*2,1 %.*BTOC - ventes PF/u);

    await w.generate();
    expect(w.exports.saved.at(-1)?.retailEntries.map((one) => one.entryId)).toEqual(["sale_1"]);
  });

  it("écartent la facture d'un particulier et son avoir, et en disent le nombre", async () => {
    const buyer: OneOffBuyerState = { ...commonPerson("oneoff_r"), ledgerChoice: "retail" };
    const invoiced = piece({ id: "inv_r", number: "FA-000002", payerCompanyId: "oneoff_r" });
    const credited = piece({ ...invoiced, id: "cn_r", number: "FA-000003", type: "381" });
    const w = world([FIRST, invoiced, credited], [ENTITY], { oneOffs: [buyer] });

    expect((await w.view()).entities).toEqual([
      expect.objectContaining({
        readyCount: 1,
        blocked: [],
        startChoices: ["FA-000001"],
        retailInvoicesSetAside: 2,
      }),
    ]);
    await w.generate("FA-000001");
    await expect(w.generate()).rejects.toBeInstanceOf(NothingToExportError);
  });
});

describe("GenerateLedgerExportHandler — le canal", () => {
  const channels = (w: World): readonly string[] =>
    w
      .csv()
      .split("\r\n")
      .slice(1, -1)
      .filter((row) => row.includes('"CCHIRAC"'))
      .map((row) => row.split(";").at(-1) ?? "");

  it("dit le moyen prévu, ou le compte qui a encaissé, et suit la facture qu'un avoir corrige", async () => {
    const settled = (
      id: string,
      means: LedgerPiece["settlement"]["means"],
      over: Partial<LedgerPiece> = {},
    ): LedgerPiece => piece({ id, number: id, settlement: { invoiceId: id, means }, ...over });
    const w = world(
      [
        settled("debit", "direct_debit"),
        settled("transfer", "bank_transfer"),
        settled("link", "card_due"),
        settled("none", "none"),
        settled("card", "card_paid"),
        settled("two", "card_paid"),
        settled("ghost", "card_paid"),
        settled("credit", "card_paid", {
          type: "381",
          settlement: { invoiceId: "card", means: "card_paid" },
        }),
      ],
      [ENTITY],
      {
        cardAccounts: new Map([
          ["card", ["lfc-stripe"]],
          ["two", ["lfc-caisse-epargne", "autre-compte"]],
        ]),
      },
    );

    await w.generate("credit");

    expect(channels(w)).toEqual([
      '"prelevement"',
      '"virement"',
      '"lien"',
      '""',
      '"stripe_lfc"',
      '"ce_lfc+autre-compte"',
      // Aucun paiement connu : rien n'est supposé.
      '""',
      '"stripe_lfc"',
    ]);
    expect(w.cards.asked).toEqual([["card", "two", "ghost"]]);
  });
});
