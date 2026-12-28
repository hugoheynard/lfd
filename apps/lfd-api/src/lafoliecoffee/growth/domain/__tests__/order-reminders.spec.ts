import type { ExpectedOrder } from "../../../../recurring/channels/commerce/index.js";
import {
  lastReminders,
  orderReminderRows,
  ordersWantedSince,
  reminderInstant,
} from "../order-reminders.js";
import type {
  LastOrders,
  NotedReminder,
  OrderSinceContact,
  RemindableCompany,
} from "../ports/order-reminders.reader.js";

const COMPANY: RemindableCompany = {
  companyId: "co_1",
  reference: "C-AAA111",
  name: "Chalet",
  status: "active",
  parent: null,
  contactName: "Camille Durand",
  contactPhone: "0600000000",
  contactRole: "owner",
  contacts: [],
};

function noted(over: Partial<NotedReminder> = {}): NotedReminder {
  return {
    contactId: "fact_1",
    companyId: "co_1",
    notedAt: new Date("2030-01-15T14:00:00.000Z"),
    day: "2030-01-15",
    mode: "phone",
    by: "Alix",
    note: null,
    ...over,
  };
}

function order(over: Partial<OrderSinceContact> = {}): OrderSinceContact {
  return {
    companyId: "co_1",
    orderId: "o_1",
    orderNumber: "ORD-1",
    placedAt: new Date("2030-01-15T15:00:00.000Z"),
    serviceDay: "2030-01-16",
    origin: "self_service",
    ...over,
  };
}

describe("reminderInstant — à partir de quand une commande suit l'appel", () => {
  it("prend l'instant de la note quand l'échange est noté le jour même", () => {
    expect(reminderInstant(noted()).toISOString()).toBe("2030-01-15T14:00:00.000Z");
  });

  it("prend minuit à Paris du jour dit quand l'échange est noté après coup", () => {
    expect(reminderInstant(noted({ day: "2030-01-14" })).toISOString()).toBe(
      "2030-01-13T23:00:00.000Z",
    );
  });

  it("juge « le jour même » à Paris, pas en UTC", () => {
    const afterMidnight = noted({
      notedAt: new Date("2030-01-15T23:30:00.000Z"),
      day: "2030-01-16",
    });
    expect(reminderInstant(afterMidnight)).toEqual(afterMidnight.notedAt);
  });
});

describe("lastReminders", () => {
  it("garde le dernier échange, même si un plus ancien a été noté ensuite", () => {
    const today = noted({ by: "Alix" });
    const lateNote = noted({
      notedAt: new Date("2030-01-15T16:00:00.000Z"),
      day: "2030-01-13",
      by: "Sacha",
    });
    expect(lastReminders([today, lateNote]).get("co_1")?.by).toBe("Alix");
  });
});

describe("orderReminderRows", () => {
  const facts = {
    lastOrders: { ordered: new Map(), offered: new Map() } as LastOrders,
    dayOrders: { byCompany: new Map<string, number>(), total: 0, offered: 0 },
    expected: [] as ExpectedOrder[],
    contacts: lastReminders([noted()]),
    ordersSince: [] as OrderSinceContact[],
  };

  it("dit qu'un client n'a jamais commandé, et que l'appel n'a rien donné", () => {
    expect(orderReminderRows([COMPANY], facts)[0]).toMatchObject({
      lastOrderAt: null,
      orderedForDay: false,
      lastContact: { by: "Alix", mode: "phone" },
      orderAfterContact: null,
    });
  });

  it("rend la dernière commande, et compte celles du jour", () => {
    const placedAt = new Date("2030-01-14T09:00:00.000Z");
    const rows = orderReminderRows([COMPANY], {
      ...facts,
      lastOrders: {
        ordered: new Map([
          [
            "co_1",
            { orderId: "o_9", orderNumber: "ORD-9", placedAt, pretaxCents: 12_345, isFirst: true },
          ],
        ]),
        offered: new Map(),
      },
      dayOrders: { byCompany: new Map([["co_1", 2]]), total: 5, offered: 0 },
    });
    expect(rows[0]).toMatchObject({
      lastOrderAt: placedAt.toISOString(),
      lastOrder: { orderId: "o_9", orderNumber: "ORD-9", pretaxCents: 12_345 },
      orderedForDay: true,
      ordersForDay: 2,
    });
  });

  it("retient la première commande passée après l'appel, quel que soit l'ordre lu", () => {
    const rows = orderReminderRows([COMPANY], {
      ...facts,
      ordersSince: [
        order({ orderId: "o_2", placedAt: new Date("2030-01-15T18:00:00.000Z") }),
        order({ origin: "back_office" }),
      ],
    });
    expect(rows[0]?.orderAfterContact).toMatchObject({ orderId: "o_1", origin: "back_office" });
  });

  it("n'attribue pas à l'appel une commande passée avant lui", () => {
    const rows = orderReminderRows([COMPANY], {
      ...facts,
      ordersSince: [order({ placedAt: new Date("2030-01-15T13:59:00.000Z") })],
    });
    expect(rows[0]?.orderAfterContact).toBeNull();
  });

  it("n'attribue pas à un client la commande d'un autre", () => {
    const rows = orderReminderRows([COMPANY], {
      ...facts,
      ordersSince: [order({ companyId: "co_2" })],
    });
    expect(rows[0]?.orderAfterContact).toBeNull();
  });

  describe("un compte principal et ses sous-comptes", () => {
    const parent = { id: "co_1", name: "Chalet" };
    const site = { ...COMPANY, companyId: "s_1", name: "Étage 1", parent };
    const other = { ...COMPANY, companyId: "s_2", name: "Étage 2", parent };
    const group = [COMPANY, site, other];

    /** Régression : un groupe servi par ses sous-comptes se lisait « jamais commandé ». */
    it("dit ce que les sous-comptes ont commandé, sans le prêter au principal", () => {
      const placedAt = new Date("2030-01-15T09:00:00.000Z");
      const last = { orderId: "o", orderNumber: "O", placedAt, pretaxCents: 1, isFirst: false };
      const [principal, first] = orderReminderRows(group, {
        ...facts,
        lastOrders: { ordered: new Map([["s_1", last]]), offered: new Map() },
        dayOrders: { byCompany: new Map([["s_1", 2]]), total: 2, offered: 0 },
      });
      expect(principal).toMatchObject({
        lastOrderAt: null,
        orderedForDay: false,
        subAccounts: { count: 2, orderedForDay: 1, lastOrderAt: placedAt.toISOString() },
      });
      expect(first).toMatchObject({ orderedForDay: true, subAccounts: null });
    });

    it("lit la commande d'un sous-compte comme la suite de l'appel au principal", () => {
      const [principal, first] = orderReminderRows(group, {
        ...facts,
        ordersSince: [
          order({ companyId: "s_2", placedAt: new Date("2030-01-15T17:00:00.000Z") }),
          order({ companyId: "s_1", orderId: "o_s1" }),
        ],
      });
      expect(principal?.orderAfterContact).toMatchObject({
        orderId: "o_s1",
        subAccountName: "Étage 1",
        subAccountsSince: 2,
      });
      expect(first?.orderAfterContact).toBeNull();
    });

    it("cherche les commandes depuis le plus ancien des deux contacts", () => {
      const contacts = lastReminders([
        noted(),
        noted({ companyId: "s_1", notedAt: new Date("2030-01-15T18:00:00.000Z") }),
      ]);
      const since = ordersWantedSince(group, contacts);
      const called = new Date("2030-01-15T14:00:00.000Z");
      expect([...since]).toEqual([
        ["co_1", called],
        ["s_1", called],
        ["s_2", called],
      ]);
    });
  });

  describe("la commande attendue", () => {
    const planned: ExpectedOrder = {
      companyId: "co_1",
      source: "basket",
      state: "expected",
      reason: null,
    };

    it("dit la récurrence prévue d'un client sans commande", () => {
      const rows = orderReminderRows([COMPANY], { ...facts, expected: [planned] });
      expect(rows[0]).toMatchObject({
        orderedForDay: false,
        expectedOrder: { source: "basket", state: "expected", reason: null },
      });
    });

    it("fait passer un refus devant ce qui se fera tout seul", () => {
      const refused: ExpectedOrder = {
        ...planned,
        source: "planner",
        state: "refused",
        reason: "Article retiré",
      };
      const rows = orderReminderRows([COMPANY], { ...facts, expected: [refused, planned] });
      expect(rows[0]?.expectedOrder).toMatchObject({ state: "refused", reason: "Article retiré" });
    });

    it("se tait quand le client a déjà sa commande du jour", () => {
      const rows = orderReminderRows([COMPANY], {
        ...facts,
        dayOrders: { byCompany: new Map([["co_1", 1]]), total: 1, offered: 0 },
        expected: [planned],
      });
      expect(rows[0]?.expectedOrder).toBeNull();
    });
  });
});
