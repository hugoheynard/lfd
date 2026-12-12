import {
  EntityMonthLedger,
  type LedgerPiece,
} from "../../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import type { LedgerAccount } from "../../../domain/entities/ledger-code-register.js";
import { LedgerAccountsReader } from "../../../domain/ports/ledger-code-register.repository.js";
import {
  MissingLedgerCodesError,
  SundryCustomersLedgerCodeMissingError,
  UnknownVatRateInLedgerError,
} from "../../../domain/errors/ledger-export-errors.js";
import {
  AccountingActivity,
  BTOB_SALES_ACTIVITY_ID,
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
import { ExportLedgerHandler } from "../export-ledger.handler.js";
import { ExportLedgerQuery } from "../ledger-export-queries.js";

const ENTITY = "le_matrice";
const BOM = "﻿";
const HEADER = `"Journal";"Date";"N° pièce";"Compte";"Libellé écriture";"Débit";"Crédit"`;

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

class MonthLedger extends EntityMonthLedger {
  readonly calls: {
    readonly entity: string;
    readonly application: string;
    readonly year: number;
    readonly month: number;
  }[] = [];

  constructor(private readonly pieces: readonly LedgerPiece[]) {
    super();
  }

  of(
    entity: string,
    application: string,
    year: number,
    month: number,
  ): Promise<readonly LedgerPiece[]> {
    this.calls.push({ entity, application, year, month });
    return Promise.resolve(this.pieces);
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
        code: "CJACQUESCHIRAC",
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
}

function piece(overrides: Partial<LedgerPiece> = {}): LedgerPiece {
  return {
    id: "inv_1",
    number: "FA-2026-000001",
    type: "380",
    issuedOn: "2026-03-02",
    payerCompanyId: "co_chirac",
    buyerName: "JACQUES CHIRAC SAS",
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    vatShares: [{ rate: 20, taxableBaseCents: 10_000, vatCents: 2_000 }],
    ...overrides,
  };
}

function handler(
  pieces: readonly LedgerPiece[],
  known = [ENTITY],
  manual: Manual = {},
): {
  readonly handler: ExportLedgerHandler;
  readonly ledger: MonthLedger;
} {
  const ledger = new MonthLedger(pieces);
  return {
    handler: new ExportLedgerHandler(
      new KnownEntities(known),
      ledger,
      new FrozenCodes(),
      new PieceActivities(manual.pieceActivities ?? new Map()),
      new Activities(),
      new OneOffs(manual.oneOffs ?? []),
      new Settings(manual.sundryCode ?? null),
    ),
    ledger,
  };
}

describe("ExportLedgerHandler", () => {
  it("refuse une société inconnue par un 404 nommé, sans lire les pièces", async () => {
    const { handler: subject, ledger } = handler([piece()], []);

    await expect(subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3))).rejects.toBeInstanceOf(
      LegalEntityNotFoundError,
    );
    expect(ledger.calls).toEqual([]);
  });

  it("rend l'en-tête seul pour un mois sans pièce, nommé VE3-AAAA-MM", async () => {
    const { handler: subject, ledger } = handler([]);

    const file = await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(file).toEqual({ csv: `${BOM}${HEADER}\r\n`, fileName: "VE3-2026-03.csv" });
    expect(ledger.calls).toEqual([
      { entity: ENTITY, application: "lafoliecoffee", year: 2026, month: 3 },
    ]);
  });

  it("ne demande que les pièces vendues par La Folie Coffee, seules à aller sur ses comptes", async () => {
    const { handler: subject, ledger } = handler([piece()]);

    await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(ledger.calls.map((call) => call.application)).toEqual(["lafoliecoffee"]);
  });

  it("écrit une facture au débit client et un avoir au crédit client", async () => {
    const { handler: subject } = handler([
      piece(),
      piece({
        id: "inv_2",
        number: "AV-2026-000002",
        type: "381",
        totalHtCents: 1_000,
        totalVatCents: 200,
        totalTtcCents: 1_200,
        vatShares: [{ rate: 20, taxableBaseCents: 1_000, vatCents: 200 }],
      }),
    ]);

    const { csv } = await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(csv.split("\r\n").slice(1, -1)).toEqual([
      `"VE3";"02/03/2026";"FA-2026-000001";"CJACQUESCHIRAC";"JACQUES CHIRAC SAS";120,00;`,
      `"VE3";"02/03/2026";"FA-2026-000001";"701400";"JACQUES CHIRAC SAS";;100,00`,
      `"VE3";"02/03/2026";"FA-2026-000001";"445700";"JACQUES CHIRAC SAS";;20,00`,
      `"VE3";"02/03/2026";"AV-2026-000002";"CJACQUESCHIRAC";"JACQUES CHIRAC SAS";;12,00`,
      `"VE3";"02/03/2026";"AV-2026-000002";"701400";"JACQUES CHIRAC SAS";10,00;`,
      `"VE3";"02/03/2026";"AV-2026-000002";"445700";"JACQUES CHIRAC SAS";2,00;`,
    ]);
  });

  it("garde le code figé d'un client dont la raison sociale a changé", async () => {
    const { handler: subject } = handler([piece({ buyerName: "CHIRAC ET FILS" })]);

    const { csv } = await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(csv).toContain('"CJACQUESCHIRAC";"CHIRAC ET FILS"');
  });

  it("refuse le mois entier quand un client n'a pas de code, et le nomme une fois", async () => {
    const orphan = { payerCompanyId: "co_neuf", buyerName: "LE NEUF" };
    const { handler: subject } = handler([piece(), piece(orphan), piece(orphan)]);

    const refusal: unknown = await subject
      .execute(new ExportLedgerQuery(ENTITY, 2026, 3))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(MissingLedgerCodesError);
    expect(refusal).toMatchObject({ payerNames: ["LE NEUF"] });
  });

  it("refuse le mois entier quand une pièce porte un taux sans compte", async () => {
    const { handler: subject } = handler([
      piece({ vatShares: [{ rate: 2.1, taxableBaseCents: 10_000, vatCents: 2_000 }] }),
    ]);

    await expect(subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3))).rejects.toBeInstanceOf(
      UnknownVatRateInLedgerError,
    );
  });

  it("passe une pièce libre aux comptes de son activité, en vigueur à son jour d'émission", async () => {
    const { handler: subject } = handler(
      [
        piece({ id: "inv_old", number: "FA-2026-000003", issuedOn: "2026-03-09" }),
        piece({ id: "inv_new", number: "FA-2026-000004", issuedOn: "2026-03-10" }),
        piece(),
      ],
      [ENTITY],
      {
        pieceActivities: new Map([
          ["inv_old", EVENTS_ACTIVITY],
          ["inv_new", EVENTS_ACTIVITY],
        ]),
      },
    );

    const { csv } = await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(csv).toContain(`"FA-2026-000003";"706100"`);
    expect(csv).toContain(`"FA-2026-000004";"706200"`);
    // Une pièce absente de `manual_invoice` est une pièce de bons.
    expect(csv).toContain(`"FA-2026-000001";"701400"`);
  });

  it("refuse le mois quand le taux d'une pièce libre n'a pas de compte dans son activité", async () => {
    const { handler: subject } = handler(
      [piece({ vatShares: [{ rate: 10, taxableBaseCents: 10_000, vatCents: 2_000 }] })],
      [ENTITY],
      { pieceActivities: new Map([["inv_1", EVENTS_ACTIVITY]]) },
    );

    await expect(subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3))).rejects.toBeInstanceOf(
      UnknownVatRateInLedgerError,
    );
  });

  it("écrit un ponctuel « clients divers » au code commun de la société", async () => {
    const { handler: subject } = handler(
      [piece({ payerCompanyId: "oneoff_1", buyerName: "Jeanne Martin" })],
      [ENTITY],
      { oneOffs: [commonPerson("oneoff_1")], sundryCode: "CDIVERS" },
    );

    const { csv } = await subject.execute(new ExportLedgerQuery(ENTITY, 2026, 3));

    expect(csv).toContain(`"CDIVERS";"Jeanne Martin";120,00;`);
  });

  it("refuse le mois, en nommant la société, quand « clients divers » n'a pas de code", async () => {
    const { handler: subject } = handler(
      [piece({ payerCompanyId: "oneoff_1", buyerName: "Jeanne Martin" })],
      [ENTITY],
      { oneOffs: [commonPerson("oneoff_1")], sundryCode: null },
    );

    const refusal: unknown = await subject
      .execute(new ExportLedgerQuery(ENTITY, 2026, 3))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(SundryCustomersLedgerCodeMissingError);
    expect(refusal).toMatchObject({ entityName: `Société ${ENTITY}` });
  });
});
