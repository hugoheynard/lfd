import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  linkOrders,
  MemoryInvoiceOrderIds,
} from "../../services/__tests__/invoice-issuer-doubles.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  BUYER,
  issueInput,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  InvoiceCompanyNotFoundError,
  InvoicedClientNotFoundError,
  InvoiceNotFoundError,
  InvoiceRoleRequiredError,
} from "../../../domain/errors/invoice-access-errors.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
import {
  FixedInvoicePeriods,
  SEPTEMBER_2026,
  FixedRoles,
  FixedSeparateOrders,
  FixedSettlementFacts,
  FixedChorusStandings,
  FixedTransferSettlements,
  MemoryCompanyInvoices,
  MemoryInvoiceById,
  MemoryPayerInvoices,
} from "../../services/__tests__/issued-invoice-doubles.js";
import { CompanyLabelReader } from "../../../domain/ports/company-label.reader.js";
import { GetIssuedInvoiceHandler } from "../get-issued-invoice.handler.js";
import { GetMyCompanyInvoiceHandler } from "../get-my-company-invoice.handler.js";
import {
  GetIssuedInvoiceQuery,
  GetMyCompanyInvoiceQuery,
  ListCompanyInvoicesQuery,
  ListMyCompanyInvoicesQuery,
} from "../issued-invoice-queries.js";
import { ListCompanyInvoicesHandler } from "../list-company-invoices.handler.js";
import { ListMyCompanyInvoicesHandler } from "../list-my-company-invoices.handler.js";
import { invoiceCardLinks } from "../../services/__tests__/invoice-pay-link-doubles.js";

// Aucune pièce au virement ici : l'horloge ne juge aucun retard.
const CLOCK = new FixedClock(new Date("2026-10-20T10:00:00.000Z"));

const SEPTEMBER = Invoice.issue(
  issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-PORT-1" } }),
);
const OCTOBER = Invoice.issue(
  issueInput({
    id: "inv_2",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    issuedOn: "2026-10-31",
    dueOn: "2026-11-14",
  }),
);
const OTHER_PAYER = Invoice.issue(
  issueInput({
    id: "inv_3",
    number: InvoiceNumber.compose("LFD", 2026, 3),
    buyer: { ...BUYER, companyId: "c_other", name: "Autre" },
  }),
);

const ALL = [SEPTEMBER, OCTOBER, OTHER_PAYER];
const invoiceById = new MemoryInvoiceById(ALL);
const payerInvoices = new MemoryPayerInvoices(ALL);
const periods = new FixedInvoicePeriods(new Map([["inv_1", SEPTEMBER_2026]]));
/** `inv_2` réglée par un virement reçu ; les autres, non. */
const TRANSFER_DAY = "2026-11-10";
const chorus = new FixedChorusStandings();
const transfers = new FixedTransferSettlements(new Map([["inv_2", TRANSFER_DAY]]));
const roles = new FixedRoles(
  new Map([
    ["u_owner:c_port", "owner"],
    ["u_compta:c_port", "billing"],
    ["u_orders:c_port", "orders"],
    ["u_site:c_site", "billing"],
    ["u_site_orders:c_site", "orders"],
  ] as const),
);
/** La facture de la maison mère `c_port` qui porte aussi le bon `o_site` du site `c_site`. */
const MOTHER = linkOrders(
  Invoice.issue(
    issueInput({
      id: "inv_9",
      number: InvoiceNumber.compose("LFD", 2026, 9),
      orders: [
        { reference: "ORD-008", receivedOn: "2026-09-20" },
        { reference: "ORD-009", receivedOn: "2026-09-21" },
      ],
    }),
  ),
  ["o_port", "o_site"],
);
/** Ce que la vue d'une pièce lit en plus de la pièce, dans l'ordre des handlers. */
const DETAIL = [periods, chorus, new MemoryInvoiceOrderIds(), transfers] as const;
const visible = new MemoryCompanyInvoices([SEPTEMBER, OCTOBER, OTHER_PAYER]);
const siteVisible = new MemoryCompanyInvoices(
  [SEPTEMBER, OCTOBER, OTHER_PAYER, MOTHER],
  new Map([["o_site", "c_site"]]),
);

describe("« Mes factures » côté client (E6)", () => {
  const list = new ListMyCompanyInvoicesHandler(
    roles,
    visible,
    periods,
    chorus,
    new FixedSettlementFacts(),
    CLOCK,
    invoiceCardLinks(),
    new FixedSeparateOrders(),
  );
  const read = new GetMyCompanyInvoiceHandler(roles, visible, ...DETAIL);

  it("le détenteur et le rôle facturation voient les pièces adressées à leur société, récentes d'abord", async () => {
    for (const user of ["u_owner", "u_compta"]) {
      const view = await list.execute(new ListMyCompanyInvoicesQuery(user, "c_port"));
      expect(view.invoices.map((invoice) => [invoice.number, invoice.period])).toEqual([
        ["FA-LFD-2026-000002", null],
        ["FA-LFD-2026-000001", "2026-09"],
      ]);
    }
  });

  it("un résumé porte la date, l'échéance et les trois totaux", async () => {
    const view = await list.execute(new ListMyCompanyInvoicesQuery("u_owner", "c_port"));

    expect(view.invoices[1]).toEqual({
      invoiceId: "inv_1",
      number: "FA-LFD-2026-000001",
      kind: "invoice",
      correctedInvoiceNumber: null,
      issuedOn: "2026-09-30",
      dueOn: "2026-10-14",
      effectiveDueOn: "2026-10-14",
      chorus: null,
      period: "2026-09",
      periodClosesAt: "2026-09-30T22:00:00.000Z",
      periodLabel: "du 1er au 30 septembre 2026",
      totalHtCents: 1_500,
      totalVatCents: 155,
      totalTtcCents: 1_655,
      documentAvailable: false,
      settlement: { status: "collection_planned", date: "2026-10-14", otherInvoicesOnDebit: 0 },
      // Une facture au prélèvement n'a pas de lien de paiement.
      payByCardUrl: null,
    });
  });

  it("deux factures : celle d'une commande à part la nomme, l'habituelle non, en une lecture", async () => {
    const separateOrders = new FixedSeparateOrders(new Map([["inv_2", "CMD-12"]]));
    const view = await new ListMyCompanyInvoicesHandler(
      roles,
      visible,
      periods,
      chorus,
      new FixedSettlementFacts(),
      CLOCK,
      invoiceCardLinks(),
      separateOrders,
    ).execute(new ListMyCompanyInvoicesQuery("u_owner", "c_port"));

    expect(view.invoices.map((invoice) => [invoice.number, invoice.separateOrderNumber])).toEqual([
      ["FA-LFD-2026-000002", "CMD-12"],
      ["FA-LFD-2026-000001", undefined],
    ]);
    expect(view.invoices[1]).not.toHaveProperty("separateOrderNumber");
    expect(separateOrders.calls).toHaveLength(1);
  });

  it("un non-membre : 404 ; un autre rôle : 403", async () => {
    await expect(
      list.execute(new ListMyCompanyInvoicesQuery("u_stranger", "c_port")),
    ).rejects.toBeInstanceOf(InvoiceCompanyNotFoundError);
    await expect(
      list.execute(new ListMyCompanyInvoicesQuery("u_orders", "c_port")),
    ).rejects.toBeInstanceOf(InvoiceRoleRequiredError);
    await expect(
      read.execute(new GetMyCompanyInvoiceQuery("u_orders", "c_port", "inv_1")),
    ).rejects.toBeInstanceOf(InvoiceRoleRequiredError);
  });

  it("le détail : lignes, ventilation, mentions, RUM — sans l'IBAN du vendeur", async () => {
    const view = await read.execute(new GetMyCompanyInvoiceQuery("u_compta", "c_port", "inv_1"));

    expect(view.lines.map((line) => line.sku)).toEqual(["PAIN", "JUS"]);
    expect(view.vat.categories.map((category) => [category.rate, category.vatCents])).toEqual([
      [5.5, 55],
      [20, 100],
    ]);
    expect(view.mentions.latePenaltyRateBasisPoints).toBe(1_415);
    expect(view.mandateReference).toBe("RUM-PORT-1");
    expect(view.orders).toEqual([
      { reference: "ORD-001", receivedOn: "2026-09-12" },
      { reference: "ORD-002", receivedOn: "2026-09-13" },
    ]);
    expect(view.documentAvailable).toBe(false);
    expect(JSON.stringify(view.seller)).not.toMatch(/iban|bic/iu);
  });

  /** Le mur est la société : la pièce d'un autre payeur est un 404, comme une pièce absente. */
  it("une facture adressée à une autre société, ou absente : 404", async () => {
    await expect(
      read.execute(new GetMyCompanyInvoiceQuery("u_owner", "c_port", "inv_3")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
    await expect(
      read.execute(new GetMyCompanyInvoiceQuery("u_owner", "c_port", "absente")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
  });
});

describe("« Mes factures » d'un site (E6, suite (a))", () => {
  const list = new ListMyCompanyInvoicesHandler(
    roles,
    siteVisible,
    periods,
    chorus,
    new FixedSettlementFacts(),
    CLOCK,
    invoiceCardLinks(),
    new FixedSeparateOrders(),
  );
  const read = new GetMyCompanyInvoiceHandler(roles, siteVisible, ...DETAIL);

  it("voit, en lecture, les pièces de sa maison mère qui couvrent un de ses bons", async () => {
    const view = await list.execute(new ListMyCompanyInvoicesQuery("u_site", "c_site"));

    expect(view.invoices.map((invoice) => invoice.number)).toEqual(["FA-LFD-2026-000009"]);
    const one = await read.execute(new GetMyCompanyInvoiceQuery("u_site", "c_site", "inv_9"));
    expect(one.payerCompanyId).toBe("c_port");
  });

  it("ne voit pas une pièce qui ne porte aucun de ses bons ; le rôle commandes : 403", async () => {
    await expect(
      read.execute(new GetMyCompanyInvoiceQuery("u_site", "c_site", "inv_1")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
    await expect(
      list.execute(new ListMyCompanyInvoicesQuery("u_site_orders", "c_site")),
    ).rejects.toBeInstanceOf(InvoiceRoleRequiredError);
  });
});

/** Un retour à traiter sur une ligne déposée qui portait trois factures. */
const REJECTED = {
  debits: [
    {
      batchId: "01B",
      batchStatus: "deposited",
      constitutedAt: new Date("2026-10-02T08:00:00.000Z"),
      requestedCollectionDay: "2026-10-09",
      noticeCollectionDay: "2026-10-08",
      returnResolution: "pending",
      returnedOn: "2026-10-12",
      invoiceCountOnDebit: 3,
    },
  ],
  blocked: false,
  transferReceivedOn: null,
} as const;

describe("« Mes factures » : règlement, total dû, filtres (plan page-mes-factures, P1)", () => {
  it("chaque pièce porte son statut ; le total dû compte le prévu et le rejeté, lus en UNE fois", async () => {
    const facts = new FixedSettlementFacts(new Map([["inv_1", REJECTED]]));
    const list = new ListMyCompanyInvoicesHandler(
      roles,
      visible,
      periods,
      chorus,
      facts,
      CLOCK,
      invoiceCardLinks(),
      new FixedSeparateOrders(),
    );

    const view = await list.execute(new ListMyCompanyInvoicesQuery("u_compta", "c_port"));

    expect(view.invoices.map((one) => [one.number, one.settlement])).toEqual([
      [
        "FA-LFD-2026-000002",
        { status: "collection_planned", date: "2026-11-14", otherInvoicesOnDebit: 0 },
      ],
      [
        "FA-LFD-2026-000001",
        { status: "collection_rejected", date: "2026-10-12", otherInvoicesOnDebit: 2 },
      ],
    ]);
    expect(view.amountDue).toEqual({
      totalCents: 2 * 1_655,
      invoiceCount: 2,
      rejectedCount: 1,
      rejectedCents: 1_655,
    });
    expect(facts.calls).toEqual([["inv_1", "inv_2"]]);
  });

  it("le filtre choisit les lignes, jamais le total dû (§7.3)", async () => {
    const facts = new FixedSettlementFacts(new Map([["inv_1", REJECTED]]));
    const list = new ListMyCompanyInvoicesHandler(
      roles,
      visible,
      periods,
      chorus,
      facts,
      CLOCK,
      invoiceCardLinks(),
      new FixedSeparateOrders(),
    );

    const view = await list.execute(
      new ListMyCompanyInvoicesQuery("u_owner", "c_port", { year: 2026, month: 10, kind: null }),
    );

    expect(view.invoices.map((one) => one.number)).toEqual(["FA-LFD-2026-000002"]);
    expect(view.amountDue.totalCents).toBe(2 * 1_655);
    const notes = await list.execute(
      new ListMyCompanyInvoicesQuery("u_owner", "c_port", {
        year: null,
        month: null,
        kind: "credit_note",
      }),
    );
    expect(notes.invoices).toEqual([]);
  });

  it("un site compte dans SON total la pièce rejetée de sa maison mère (Q-C)", async () => {
    const facts = new FixedSettlementFacts(new Map([["inv_9", REJECTED]]));
    const list = new ListMyCompanyInvoicesHandler(
      roles,
      siteVisible,
      periods,
      chorus,
      facts,
      CLOCK,
      invoiceCardLinks(),
      new FixedSeparateOrders(),
    );

    const view = await list.execute(new ListMyCompanyInvoicesQuery("u_site", "c_site"));

    expect(view.amountDue).toMatchObject({ invoiceCount: 1, rejectedCount: 1 });
  });

  it("le mur passe avant toute lecture : un autre rôle, 403, et rien n'est lu", async () => {
    const facts = new FixedSettlementFacts();
    const list = new ListMyCompanyInvoicesHandler(
      roles,
      visible,
      periods,
      chorus,
      facts,
      CLOCK,
      invoiceCardLinks(),
      new FixedSeparateOrders(),
    );

    await expect(
      list.execute(new ListMyCompanyInvoicesQuery("u_orders", "c_port")),
    ).rejects.toBeInstanceOf(InvoiceRoleRequiredError);
    expect(facts.calls).toEqual([]);
  });
});

/** L'annuaire ne connaît que `c_new` ; `asked` dit ce qu'on lui a demandé. */
class FixedLabels extends CompanyLabelReader {
  readonly asked: string[] = [];

  labelOf(companyId: string): Promise<string | null> {
    this.asked.push(companyId);
    return Promise.resolve(companyId === "c_new" ? "Le Nouveau" : null);
  }
}

describe("les factures depuis le back-office (E6)", () => {
  // Régression : un identifiant inconnu se lisait « aucune facture » (2026-12-16).
  it("un client inconnu : 404 ; un client sans facture : une liste vide", async () => {
    const list = new ListCompanyInvoicesHandler(
      payerInvoices,
      periods,
      chorus,
      DETAIL[2],
      new FixedLabels(),
    );

    await expect(list.execute(new ListCompanyInvoicesQuery("inconnu"))).rejects.toBeInstanceOf(
      InvoicedClientNotFoundError,
    );
    expect((await list.execute(new ListCompanyInvoicesQuery("c_new"))).invoices).toEqual([]);
  });

  it("la fiche lit celles de la société ; la comptabilité lit n'importe quelle pièce", async () => {
    const labels = new FixedLabels();
    const list = await new ListCompanyInvoicesHandler(
      payerInvoices,
      periods,
      chorus,
      DETAIL[2],
      labels,
    ).execute(new ListCompanyInvoicesQuery("c_other"));
    expect(list.invoices.map((invoice) => invoice.number)).toEqual(["FA-LFD-2026-000003"]);
    expect(labels.asked).toEqual([]);

    const one = await new GetIssuedInvoiceHandler(invoiceById, ...DETAIL).execute(
      new GetIssuedInvoiceQuery("inv_3"),
    );
    expect(one.payerCompanyId).toBe("c_other");
    await expect(
      new GetIssuedInvoiceHandler(invoiceById, ...DETAIL).execute(
        new GetIssuedInvoiceQuery("absente"),
      ),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
  });
});

describe("« Réglée par virement le … » dans la vue d'une pièce (V7)", () => {
  it("le back-office lit le jour du virement reçu qui règle la facture, et null sinon", async () => {
    const handler = new GetIssuedInvoiceHandler(invoiceById, ...DETAIL);

    expect((await handler.execute(new GetIssuedInvoiceQuery("inv_2"))).settledByTransferOn).toBe(
      TRANSFER_DAY,
    );
    expect(
      (await handler.execute(new GetIssuedInvoiceQuery("inv_1"))).settledByTransferOn,
    ).toBeNull();
  });

  it("le client lit le même jour dans sa facture", async () => {
    const handler = new GetMyCompanyInvoiceHandler(roles, visible, ...DETAIL);

    const view = await handler.execute(new GetMyCompanyInvoiceQuery("u_owner", "c_port", "inv_2"));

    expect(view.settledByTransferOn).toBe(TRANSFER_DAY);
  });
});

describe("« Mes factures » d'un organisme public : l'échéance part du dépôt sur Chorus (P3, T3′)", () => {
  /** Émise le 30 septembre, délai figé de 30 jours : échéance imprimée au 30 octobre. */
  const ARMY_INVOICE = Invoice.issue(
    issueInput({
      id: "inv_army",
      number: InvoiceNumber.compose("LFD", 2026, 20),
      buyer: { ...BUYER, companyId: "c_army", name: "Base de défense", legalForm: "public_state" },
      dueOn: "2026-10-30",
      paymentMeans: { code: "58" },
    }),
  );
  const armyRoles = new FixedRoles(new Map([["u_army:c_army", "billing"]] as const));
  const armyVisible = new MemoryCompanyInvoices([ARMY_INVOICE]);
  const list = (standings: FixedChorusStandings) =>
    new ListMyCompanyInvoicesHandler(
      armyRoles,
      armyVisible,
      periods,
      standings,
      new FixedSettlementFacts(),
      CLOCK,
      invoiceCardLinks(),
      new FixedSeparateOrders(),
    );

  it("non déposée : virement attendu, sans date, et l'état « à déposer »", async () => {
    const view = await list(new FixedChorusStandings()).execute(
      new ListMyCompanyInvoicesQuery("u_army", "c_army"),
    );

    expect(view.invoices[0]).toMatchObject({
      dueOn: "2026-10-30",
      effectiveDueOn: null,
      chorus: { state: "to_deposit", paymentDeadlineDays: 30 },
      settlement: { status: "transfer_expected", date: null },
    });
  });

  it("déposée le 5 octobre : échéance effective au 4 novembre, pas encore en retard le 20 octobre", async () => {
    const standings = new FixedChorusStandings(
      new Map([
        [
          "inv_army",
          { depositedOn: "2026-10-05", rejectedOn: null, rejectionReason: null, acceptedOn: null },
        ],
      ]),
    );

    const view = await list(standings).execute(new ListMyCompanyInvoicesQuery("u_army", "c_army"));

    expect(view.invoices[0]).toMatchObject({
      effectiveDueOn: "2026-11-04",
      chorus: { state: "deposited", depositedOn: "2026-10-05" },
      settlement: { status: "transfer_expected", date: "2026-11-04" },
    });
    expect(standings.calls).toEqual([["inv_army"]]);
  });
});
