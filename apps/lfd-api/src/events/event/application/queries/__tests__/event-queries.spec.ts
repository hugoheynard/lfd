import { instantToLocal } from "@lfd/contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import type { EventOrderDetailRecord, EventRecord } from "../../../domain/ports/event.reader.js";
import {
  KnownArticles,
  KnownLinkedOrders,
  KnownQuotes,
} from "../../commands/__tests__/commerce-doubles.js";
import { RecordingEventReader } from "../../commands/__tests__/event-doubles.js";
import { linkedOrder } from "../../../../supply-order/application/__tests__/supply-doubles.js";
import { GetEventHandler } from "../get-event.handler.js";
import { GetEventQuery } from "../get-event.query.js";
import { ListEventArticlesHandler } from "../list-event-articles.handler.js";
import { ListEventsHandler } from "../list-events.handler.js";
import { ListEventsQuery } from "../list-events.query.js";

/** Tard le soir en UTC : à Paris, c'est déjà le lendemain. */
const LATE_UTC = new Date(Date.UTC(2026, 11, 31, 23, 30));

describe("ListEventsHandler", () => {
  it("demande la table au jour de Paris, pas au jour UTC", async () => {
    const reader = new RecordingEventReader();
    await new ListEventsHandler(reader, new FixedClock(LATE_UTC)).execute(
      new ListEventsQuery("2026-12-01", null),
    );
    expect(reader.asked).toEqual([
      { window: { from: "2026-12-01", to: null }, today: instantToLocal(LATE_UTC).day },
    ]);
    expect(reader.asked[0]?.today).not.toBe(LATE_UTC.toISOString().slice(0, 10));
  });
});

describe("GetEventHandler", () => {
  const record: EventRecord = {
    id: "evt_1",
    name: "Salon",
    date: "2026-12-05",
    endDate: "2026-12-05",
    applications: ["lafoliecoffee"],
    archivedAt: null,
    functionSheets: [],
    orderTerms: null,
    contact: { name: "Mme Roy", phone: null, email: null },
    orders: [],
    kind: "customer",
    organizer: { id: "hotel", name: "Hôtel" },
    quoteId: "q_1",
  };

  it("rend le détail, et l'état du devis lu en comptabilité, sans son client", async () => {
    const reader = new RecordingEventReader([], new Map([["evt_1", record]]));
    const quote = { id: "q_1", number: "DV-1", state: "sent" } as const;
    const quotes = new KnownQuotes([{ ...quote, companyId: "c_1" }]);
    const { quoteId: _quoteId, ...detail } = record;
    await expect(
      new GetEventHandler(reader, quotes, new KnownLinkedOrders()).execute(
        new GetEventQuery("evt_1"),
      ),
    ).resolves.toEqual({ ...detail, quote });
  });

  it("🔴 dit où en sont les commandes de l'atelier, en UNE lecture pour tout l'événement", async () => {
    const order = (id: string, orderId: string | null): EventOrderDetailRecord => ({
      id,
      name: "Buffet",
      day: "2026-12-05",
      time: null,
      fulfillment: { method: "delivery", address: null },
      lines: [],
      linesRevision: 0,
      purchaseOrders: [],
      supplyLink:
        orderId === null ? null : { orderId, purchaseOrderId: "bon_1", purchaseOrderVersion: 2 },
    });
    const orders = [order("o1", "ord_1"), order("o2", null), order("o3", "ord_3")];
    const reader = new RecordingEventReader([], new Map([["evt_1", { ...record, orders }]]));
    const cancelled = linkedOrder({ orderId: "ord_3", orderNumber: "LFC-3", state: "cancelled" });
    const linked = new KnownLinkedOrders([linkedOrder(), cancelled]);

    const view = await new GetEventHandler(reader, new KnownQuotes(), linked).execute(
      new GetEventQuery("evt_1"),
    );

    const bon = { purchaseOrderId: "bon_1", purchaseOrderVersion: 2 };
    expect(view.orders.map(({ supplyOrder }) => supplyOrder)).toEqual([
      { ...linkedOrder(), ...bon },
      null,
      { ...cancelled, ...bon },
    ]);
    expect(linked.asked).toEqual([["ord_1", "ord_3"]]);
  });

  it("404 sur un événement inconnu", async () => {
    await expect(
      new GetEventHandler(
        new RecordingEventReader(),
        new KnownQuotes(),
        new KnownLinkedOrders(),
      ).execute(new GetEventQuery("absent")),
    ).rejects.toThrow(EventNotFoundError);
  });
});

describe("ListEventArticlesHandler", () => {
  it("rend le produit, son nom et son unité de vente, rien d'autre", async () => {
    const croissant = { sku: "VIE-001", name: "Croissant", saleUnit: "piece" } as const;
    await expect(
      new ListEventArticlesHandler(new KnownArticles([croissant])).execute(),
    ).resolves.toEqual([croissant]);
  });
});
