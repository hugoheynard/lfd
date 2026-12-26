import {
  OrderDeliveryHistoryReader,
  type OrderDeliveryStopFact,
} from "../../../../../delivery/channels/commerce/index.js";
import {
  OrderHandoverHistoryReader,
  type OrderHandoverHistoryFact,
} from "../../../../../handover/channels/commerce/index.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InvoiceDossierLateFeeRateMissingError } from "../../../domain/errors/invoice-dossier-errors.js";
import {
  FutureStatementPeriodError,
  StatementCompanyNotFoundError,
} from "../../../domain/errors/statement-errors.js";
import {
  InvoiceDossierReader,
  type InvoiceDossierOrder,
} from "../../../domain/ports/invoice-dossier.reader.js";
import {
  StatementBillingReader,
  type BillingFollow,
  type SelfPayingEntity,
} from "../../../domain/ports/statement-billing.reader.js";
import { InvoiceIssuersReader } from "../../../domain/ports/invoice-issuers.reader.js";
import { StatementBuyerReader } from "../../../domain/ports/statement-buyer.reader.js";
import type { StatementBuyer } from "../../../domain/entities/billing-statement.js";
import type { InvoiceSellerFacts } from "../../../domain/services/invoice-issuance-blockers.js";
import { InvoicePaymentTerms } from "../../../../../invoicing/channels/issuer/index.js";
import {
  FixedModeDates,
  FixedPayerModes,
} from "../../commands/__tests__/monthly-invoice-doubles.js";
import type { BillingCycle } from "../../../domain/services/billing-cycle.js";
import type { FrozenInvoiceOrder } from "../../../domain/services/invoice-dossier.types.js";
import { ExportInvoiceDossierHandler } from "../export-invoice-dossier.handler.js";
import { GetInvoiceDossierHandler } from "../get-invoice-dossier.handler.js";
import { ExportInvoiceDossierQuery, GetInvoiceDossierQuery } from "../invoice-dossier-queries.js";

/**
 * Dates absolues sur une horloge FIXÉE — jamais comparées au mur (CLAUDE.md §5).
 * 5 octobre 2026, midi à Paris.
 */
const NOW = new Date("2026-10-05T10:00:00.000Z");
/** La clôture de septembre 2026 (mensuel au 1er) — l'identité de la période. */
const SEPTEMBER_CLOSES_AT = "2026-09-30T22:00:00.000Z";

/** Retient ce qui est demandé ; rend les bons des sociétés demandées. */
class RecordingDossiers extends InvoiceDossierReader {
  readonly asked: { companyIds: readonly string[]; cycle: BillingCycle }[] = [];

  constructor(
    private readonly name: string | null,
    private readonly entries: readonly InvoiceDossierOrder[],
  ) {
    super();
  }

  dossierCompanyName(): Promise<string | null> {
    return Promise.resolve(this.name);
  }

  dossierOrders(
    companyIds: readonly string[],
    cycle: BillingCycle,
  ): Promise<readonly InvoiceDossierOrder[]> {
    this.asked.push({ companyIds, cycle });
    return Promise.resolve(
      this.entries.filter(
        (entry) =>
          companyIds.includes(entry.companyId) ||
          (entry.billedCompanyId !== null && companyIds.includes(entry.billedCompanyId)),
      ),
    );
  }
}

class FixedBilling extends StatementBillingReader {
  constructor(private readonly towards: readonly BillingFollow[] = []) {
    super();
  }

  followsTowards(): Promise<readonly BillingFollow[]> {
    return Promise.resolve(this.towards);
  }

  followsOf(): Promise<readonly BillingFollow[]> {
    return Promise.resolve([]);
  }

  selfPayingSubAccounts(): Promise<readonly SelfPayingEntity[]> {
    return Promise.resolve([]);
  }
}

/** Rend les retraits connus, et retient chaque lot demandé (une lecture par dossier). */
class FixedHandovers extends OrderHandoverHistoryReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly facts: readonly OrderHandoverHistoryFact[] = []) {
    super();
  }

  ofOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, OrderHandoverHistoryFact>> {
    this.asked.push(orderIds);
    return Promise.resolve(
      new Map(
        this.facts.filter((fact) => orderIds.includes(fact.orderId)).map((f) => [f.orderId, f]),
      ),
    );
  }
}

class FixedStops extends OrderDeliveryHistoryReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly facts: readonly OrderDeliveryStopFact[] = []) {
    super();
  }

  ofOrders(orderIds: readonly string[]): Promise<readonly OrderDeliveryStopFact[]> {
    this.asked.push(orderIds);
    return Promise.resolve(this.facts.filter((fact) => orderIds.includes(fact.orderId)));
  }
}

/** Les entités en service, telles quelles. */
class FixedIssuers extends InvoiceIssuersReader {
  constructor(private readonly issuers: readonly InvoiceSellerFacts[]) {
    super();
  }

  activeIssuers(): Promise<readonly InvoiceSellerFacts[]> {
    return Promise.resolve(this.issuers);
  }
}

/** Les payeurs connus ; retient les sociétés demandées. */
class FixedBuyers extends StatementBuyerReader {
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly buyers: readonly StatementBuyer[]) {
    super();
  }

  buyersOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, StatementBuyer>> {
    this.asked.push(companyIds);
    return Promise.resolve(
      new Map(
        this.buyers.filter((b) => companyIds.includes(b.companyId)).map((b) => [b.companyId, b]),
      ),
    );
  }
}

/** Une entité complète, mentions comprises : elle ne bloque rien. */
const COMPLETE_SELLER: InvoiceSellerFacts = {
  legalEntityId: "le1",
  name: "La Folie Douce SAS",
  legalForm: "SAS",
  rcs: "Paris B 123 456 789",
  vatNumber: "FR12123456789",
  archived: false,
  paymentTerms: InvoicePaymentTerms.create({
    latePenaltyRateBasisPoints: 1_415,
    recoveryIndemnityCents: 4_000,
    earlyPaymentDiscount: "néant",
  }),
  invoicePrefix: "LFD",
};

const COMPLETE_BUYER: StatementBuyer = {
  companyId: "c1",
  name: "Maison mère",
  legalForm: "SARL",
  siret: "73282932000074",
  siren: "732829320",
  vatNumber: "FR44732829320",
  billingAddressLines: ["1 rue du Four", "75001 Paris", "France"],
};

/** Un bon d'une baguette à 1,00 € HT, 5,5 %, ventilé et cohérent. */
function bon(
  reference: string,
  requestedDeliveryDate: string | null,
  overrides: Partial<FrozenInvoiceOrder> = {},
): FrozenInvoiceOrder {
  return {
    reference,
    createdAt: new Date("2026-09-12T08:00:00.000Z"),
    requestedDeliveryDate,
    lines: [
      {
        sku: "BAG-001",
        productNameSnapshot: "Baguette",
        unitPriceMillicents: 100_000,
        vatRate: "5.50",
        quantity: 1,
        saleUnit: "piece",
        lineTotalCents: 100,
      },
    ],
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: null,
    lateFeeCents: 0,
    lateFeeVatRate: null,
    vatShares: [{ rate: 5.5, amountCents: 6 }],
    vatCents: 6,
    totalCents: 106,
    ...overrides,
  };
}

function entry(
  companyId: string,
  order: FrozenInvoiceOrder,
  billedCompanyId: string | null = null,
): InvoiceDossierOrder {
  return {
    orderId: `id-${order.reference}`,
    companyId,
    billedCompanyId,
    order,
    place: { method: "pickup", label: "Labo", address: "1 rue du Four, 75001 Paris" },
    cancelledAfterInvoicing: false,
    deliveredWithOrderId: null,
  };
}

const SITE_FOLLOW: BillingFollow = {
  companyId: "site",
  payerId: "c1",
  payerName: "Maison mère",
  validFrom: new Date("2026-01-01T00:00:00.000Z"),
  validTo: null,
};

function getHandler(
  reader: InvoiceDossierReader,
  billing = new FixedBilling(),
  handovers = new FixedHandovers(),
  stops = new FixedStops(),
  issuers = new FixedIssuers([COMPLETE_SELLER]),
  buyers = new FixedBuyers([COMPLETE_BUYER]),
) {
  return new GetInvoiceDossierHandler(
    reader,
    billing,
    handovers,
    stops,
    new FixedClock(NOW),
    issuers,
    buyers,
    new FixedModeDates(),
    new FixedPayerModes(),
  );
}

describe("GetInvoiceDossierHandler", () => {
  it("lit le mois demandé, pour la société et ses sites suivis, et rend le dossier", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-1", "2026-09-14")),
      entry("site", bon("ORD-2", "2026-09-15")),
    ]);
    const view = await getHandler(reader, new FixedBilling([SITE_FOLLOW])).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(reader.asked[0]?.companyIds).toEqual(["c1", "site"]);
    expect(reader.asked[0]?.cycle.startsAt.toISOString()).toBe("2026-08-31T22:00:00.000Z");
    expect(view.cycle).toMatchObject({
      periodClosesAt: SEPTEMBER_CLOSES_AT,
      periodLabel: "du 1er au 30 septembre 2026",
      inProgress: false,
    });
    expect(view.orders.map((order) => order.reference)).toEqual(["ORD-1", "ORD-2"]);
    expect(view.invoice.lines).toEqual([
      expect.objectContaining({
        sku: "BAG-001",
        unitCode: "H87",
        quantityThousandths: 2_000,
        amountCents: 200,
      }),
    ]);
    expect(view.ordersTotalCents).toBe(212);
    expect(view.differenceCents).toBe(view.gaps.totalCents);
    expect(view.threeGapInvariantHolds).toBe(true);
  });

  /** Régression : une seule simulation du cycle annonçait 2,11 €, le total d'aucune facture. */
  it("fait une facture par facture réelle, chacune avec sa TVA, et leur somme", async () => {
    const separateOrder = { orderId: "id-ORD-1", orderNumber: "ORD-1" };
    const reader = new RecordingDossiers("Maison mère", [
      {
        ...entry("c1", bon("ORD-1", "2026-09-14")),
        bill: { key: "invoice:2", number: "FA-2", commitmentNumber: null, separateOrder },
      },
      {
        ...entry("c1", bon("ORD-2", "2026-09-15")),
        bill: { key: "invoice:1", number: "FA-1", commitmentNumber: null },
      },
    ]);
    const view = await getHandler(reader).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(view.invoice.totalCents).toBe(211);
    expect(
      view.invoices?.map((bill) => [
        bill.number,
        bill.separateOrder,
        bill.orderReferences,
        bill.invoice.totalCents,
        bill.differenceCents,
      ]),
    ).toEqual([
      ["FA-1", undefined, ["ORD-2"], 106, 0],
      ["FA-2", separateOrder, ["ORD-1"], 106, 0],
    ]);
    expect(view.invoicesTotalCents).toBe(212);
  });

  it("garde au dossier le bon annulé après facturation, marqué", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-1", "2026-09-14")),
      { ...entry("c1", bon("ORD-2", "2026-09-15")), cancelledAfterInvoicing: true },
    ]);
    const view = await getHandler(reader, new FixedBilling([])).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(view.orders.map((order) => [order.reference, order.cancelledAfterInvoicing])).toEqual([
      ["ORD-1", false],
      ["ORD-2", true],
    ]);
    expect(view.ordersTotalCents).toBe(212);
  });

  it("écarte le bon d'un site que la société ne réglait pas, comme le relevé", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-1", "2026-09-14")),
      entry("site", bon("ORD-2", "2026-09-15"), "autre-payeur"),
    ]);
    const view = await getHandler(reader, new FixedBilling([SITE_FOLLOW])).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(view.orders.map((order) => order.reference)).toEqual(["ORD-1"]);
  });

  it("signale les bons livrés hors de la période et ceux sans date, sans les retirer", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-1", "2026-09-14")),
      entry("c1", bon("ORD-2", "2026-10-02")),
      entry("c1", bon("ORD-3", null)),
    ]);
    const view = await getHandler(reader).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(view.orders).toHaveLength(3);
    expect(view.outsidePeriodOrders).toEqual([
      { reference: "ORD-2", requestedDeliveryDate: "2026-10-02" },
    ]);
    expect(view.ordersWithoutDate).toEqual(["ORD-3"]);
  });

  it("ne signale aucun manque quand le vendeur et le payeur sont complets", async () => {
    const buyers = new FixedBuyers([COMPLETE_BUYER]);
    const view = await getHandler(
      new RecordingDossiers("Maison mère", []),
      new FixedBilling(),
      new FixedHandovers(),
      new FixedStops(),
      new FixedIssuers([COMPLETE_SELLER]),
      buyers,
    ).execute(new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT));

    expect(view.issuanceBlockers).toEqual([]);
    expect(buyers.asked).toEqual([["c1"]]);
  });

  it("liste ce qui empêcherait d'émettre : mentions absentes, payeur sans SIREN ni TVA", async () => {
    const view = await getHandler(
      new RecordingDossiers("Maison mère", []),
      new FixedBilling(),
      new FixedHandovers(),
      new FixedStops(),
      new FixedIssuers([{ ...COMPLETE_SELLER, paymentTerms: InvoicePaymentTerms.empty() }]),
      new FixedBuyers([{ ...COMPLETE_BUYER, siren: "", vatNumber: "" }]),
    ).execute(new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT));

    expect(view.issuanceBlockers.map((blocker) => blocker.code)).toEqual([
      "payment_terms_missing",
      "buyer_siren_missing",
      "buyer_vat_missing",
    ]);
  });

  it("dit qu'aucune entité n'émet, et qu'un payeur absent de l'annuaire n'a pas d'acheteur", async () => {
    const view = await getHandler(
      new RecordingDossiers("Maison mère", []),
      new FixedBilling(),
      new FixedHandovers(),
      new FixedStops(),
      new FixedIssuers([]),
      new FixedBuyers([]),
    ).execute(new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT));

    expect(view.issuanceBlockers.map((blocker) => blocker.code)).toEqual([
      "no_issuer",
      "buyer_unknown",
    ]);
  });

  it("refuse une société inconnue et une période future", async () => {
    await expect(
      getHandler(new RecordingDossiers(null, [])).execute(
        new GetInvoiceDossierQuery("x", undefined),
      ),
    ).rejects.toBeInstanceOf(StatementCompanyNotFoundError);
    await expect(
      getHandler(new RecordingDossiers("Maison mère", [])).execute(
        new GetInvoiceDossierQuery("c1", "2026-11-30T23:00:00.000Z"),
      ),
    ).rejects.toBeInstanceOf(FutureStatementPeriodError);
  });

  it("lit l'historique de tous les bons en UN lot par bloc, et signale le bon jamais retiré", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-1", "2026-09-14")),
      entry("c1", bon("ORD-2", "2026-09-15")),
      entry("c1", bon("ORD-3", "2026-09-16")),
    ]);
    const handovers = new FixedHandovers([
      {
        orderId: "id-ORD-1",
        handedOverAt: new Date("2026-09-14T07:30:00.000Z"),
        via: "scan",
        atDoor: false,
        afterTheFact: null,
      },
      {
        orderId: "id-ORD-2",
        handedOverAt: new Date("2026-09-16T09:00:00.000Z"),
        via: "manual",
        atDoor: true,
        afterTheFact: null,
      },
    ]);
    // ORD-2 : rapporté le 15, replacé et livré le 16.
    const stops = new FixedStops([
      {
        orderId: "id-ORD-2",
        serviceDay: "2026-09-15",
        placedAt: new Date("2026-09-14T15:00:00.000Z"),
        departedAt: new Date("2026-09-15T06:00:00.000Z"),
        closedAt: new Date("2026-09-15T08:00:00.000Z"),
        broughtBackAt: new Date("2026-09-15T08:00:00.000Z"),
      },
      {
        orderId: "id-ORD-2",
        serviceDay: "2026-09-16",
        placedAt: new Date("2026-09-15T14:00:00.000Z"),
        departedAt: new Date("2026-09-16T06:00:00.000Z"),
        closedAt: new Date("2026-09-16T09:00:00.000Z"),
        broughtBackAt: null,
      },
    ]);
    const view = await getHandler(reader, new FixedBilling(), handovers, stops).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(handovers.asked).toEqual([["id-ORD-1", "id-ORD-2", "id-ORD-3"]]);
    expect(stops.asked).toEqual([["id-ORD-1", "id-ORD-2", "id-ORD-3"]]);
    expect(view.neverHandedOver).toEqual(["ORD-3"]);
    expect(view.orders[0]?.history).toEqual([
      {
        kind: "handed_over",
        at: "2026-09-14T07:30:00.000Z",
        serviceDay: null,
        via: "scan",
        afterTheFact: null,
      },
    ]);
    expect(view.orders[0]?.place).toEqual({
      method: "pickup",
      label: "Labo",
      address: "1 rue du Four, 75001 Paris",
    });
    expect(view.orders[1]?.history.map((event) => event.kind)).toEqual([
      "departed",
      "brought_back",
      "replaced",
      "departed",
      "handed_over_at_door",
    ]);
    expect(view.orders[1]?.actualDeliveryDay).toBe("2026-09-16");
    expect(view.orders[2]?.history).toEqual([]);
  });

  /**
   * Régression : un complément ajouté après coup (ORD-101, livré avec ORD-48)
   * était signalé « jamais retiré » — il n'a aucun retrait à lui (2026-12-02).
   */
  it("prend le retrait de la commande d'origine pour un complément qui n'en a pas à lui", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-48", "2026-09-14")),
      { ...entry("c1", bon("ORD-101", "2026-09-14")), deliveredWithOrderId: "id-ORD-48" },
      { ...entry("c1", bon("ORD-102", "2026-09-15")), deliveredWithOrderId: "id-ORD-48" },
    ]);
    const handovers = new FixedHandovers([
      {
        orderId: "id-ORD-48",
        handedOverAt: new Date("2026-09-14T07:30:00.000Z"),
        via: "scan",
        atDoor: false,
        afterTheFact: null,
      },
    ]);
    // ORD-102 est parti dans SA tournée et n'a pas été remis : il reste signalé.
    const stops = new FixedStops([
      {
        orderId: "id-ORD-102",
        serviceDay: "2026-09-15",
        placedAt: new Date("2026-09-14T15:00:00.000Z"),
        departedAt: new Date("2026-09-15T06:00:00.000Z"),
        closedAt: null,
        broughtBackAt: null,
      },
    ]);

    const view = await getHandler(reader, new FixedBilling(), handovers, stops).execute(
      new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT),
    );

    expect(handovers.asked).toEqual([["id-ORD-48", "id-ORD-101", "id-ORD-102"]]);
    expect(view.neverHandedOver).toEqual(["ORD-102"]);
    expect(view.orders[1]?.history).toEqual(view.orders[0]?.history);
  });

  it("arrête le dossier sur une surtaxe sans taux, en nommant le bon", async () => {
    const reader = new RecordingDossiers("Maison mère", [
      entry("c1", bon("ORD-7", "2026-09-14", { lateFeeCents: 50, totalCents: 156 })),
    ]);
    await expect(
      getHandler(reader).execute(new GetInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT)),
    ).rejects.toBeInstanceOf(InvoiceDossierLateFeeRateMissingError);
  });
});

describe("ExportInvoiceDossierHandler", () => {
  const reader = new RecordingDossiers("Maison mère", [
    entry("c1", bon("ORD-1", "2026-09-14")),
    entry("c1", bon("ORD-2", null)),
  ]);
  const handler = new ExportInvoiceDossierHandler(
    reader,
    new FixedBilling(),
    new FixedHandovers([
      {
        orderId: "id-ORD-1",
        handedOverAt: new Date("2026-09-14T07:30:00.000Z"),
        via: "scan",
        atDoor: false,
        afterTheFact: null,
      },
    ]),
    new FixedStops(),
    new FixedClock(NOW),
    new FixedIssuers([COMPLETE_SELLER]),
    new FixedModeDates(),
    new FixedPayerModes(),
  );

  it("rend la facture en CSV, euros à la virgule, et la nomme simulée", async () => {
    const file = await handler.execute(
      new ExportInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT, "invoice"),
    );

    expect(file.fileName).toBe("DOSSIER-FACTURE-SIMULEE-Maison mère-20260930.csv");
    expect(file.csv.startsWith("﻿")).toBe(true);
    expect(file.csv).toContain('"BAG-001";"Baguette";"1,00000";"5,5 %";2;"pièce(s)";2,00');
  });

  it("rend les bons, et dit celui qui n'a pas de date", async () => {
    const file = await handler.execute(
      new ExportInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT, "orders"),
    );

    expect(file.fileName).toBe("DOSSIER-BONS-Maison mère-20260930.csv");
    expect(file.csv).toContain('"sans date demandée"');
    expect(file.csv).toContain('"Facturés sans aucun fait de retrait : ORD-2"');
    expect(file.csv).toContain('"Retrait — Labo, 1 rue du Four, 75001 Paris"');
    expect(file.csv).toContain('"retiré au comptoir 2026-09-14T07:30:00.000Z (scan)"');
  });

  it("rend les écarts, et leur somme", async () => {
    const file = await handler.execute(
      new ExportInvoiceDossierQuery("c1", SEPTEMBER_CLOSES_AT, "gaps"),
    );

    expect(file.fileName).toBe("DOSSIER-ECARTS-Maison mère-20260930.csv");
    expect(file.csv).toContain('"Total";"total facture − Σ bons"');
  });
});
