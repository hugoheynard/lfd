import { ExpectedOrders } from "../../../../../recurring/channels/commerce/index.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  OrderRemindersReader,
  type DayOrders,
  type LastOrders,
  type NotedReminder,
  type OrderSinceContact,
  type RemindableCompany,
} from "../../../domain/ports/order-reminders.reader.js";
import { GetOrderRemindersHandler } from "../get-order-reminders.handler.js";
import { GetOrderRemindersQuery } from "../get-order-reminders.query.js";

const NOW = new Date("2030-01-15T23:30:00.000Z");

class FakeReader extends OrderRemindersReader {
  readonly askedDays: string[] = [];
  readonly askedSince: ReadonlyMap<string, Date>[] = [];
  contactsFrom: Date | null = null;
  constructor(private readonly noted: readonly NotedReminder[]) {
    super();
  }
  companies(): Promise<readonly RemindableCompany[]> {
    return Promise.resolve([
      {
        companyId: "co_1",
        reference: "C-AAA111",
        name: "Chalet",
        status: "active",
        parent: null,
        contactName: "",
        contactPhone: "",
        contactRole: null,
        contacts: [],
      },
    ]);
  }
  lastOrders(): Promise<LastOrders> {
    return Promise.resolve({ ordered: new Map(), offered: new Map() });
  }
  ordersFor(day: string): Promise<DayOrders> {
    this.askedDays.push(day);
    return Promise.resolve({ byCompany: new Map(), total: 3, offered: 1 });
  }
  contactsSince(since: Date): Promise<readonly NotedReminder[]> {
    this.contactsFrom = since;
    return Promise.resolve(this.noted);
  }
  ordersAfter(since: ReadonlyMap<string, Date>): Promise<readonly OrderSinceContact[]> {
    this.askedSince.push(since);
    return Promise.resolve([]);
  }
}

class NothingExpected extends ExpectedOrders {
  readonly askedDays: string[] = [];
  forDay(day: string): ReturnType<ExpectedOrders["forDay"]> {
    this.askedDays.push(day);
    return Promise.resolve([]);
  }
}

describe("GetOrderRemindersHandler", () => {
  it("lit le jour demandé, et dit aujourd'hui à Paris", async () => {
    const reader = new FakeReader([]);
    const expected = new NothingExpected();
    const view = await new GetOrderRemindersHandler(reader, expected, new FixedClock(NOW)).execute(
      new GetOrderRemindersQuery("2030-01-17"),
    );
    expect(reader.askedDays).toEqual(["2030-01-17"]);
    expect(expected.askedDays).toEqual(["2030-01-17"]);
    expect(view.ordersForDay).toBe(3);
    expect(view.offeredOrdersForDay).toBe(1);
    expect(view.today).toBe("2030-01-16");
    expect(reader.contactsFrom?.toISOString()).toBe("2030-01-01T23:30:00.000Z");
  });

  it("ne cherche pas de commandes quand personne n'a été contacté", async () => {
    const reader = new FakeReader([]);
    await new GetOrderRemindersHandler(reader, new NothingExpected(), new FixedClock(NOW)).execute(
      new GetOrderRemindersQuery("2030-01-17"),
    );
    expect(reader.askedSince).toHaveLength(0);
  });

  it("cherche les commandes de chaque client depuis son dernier contact", async () => {
    const notedAt = new Date("2030-01-15T14:00:00.000Z");
    const reader = new FakeReader([
      {
        contactId: "fact_1",
        companyId: "co_1",
        notedAt,
        day: "2030-01-15",
        mode: "phone",
        by: null,
        note: null,
      },
    ]);
    await new GetOrderRemindersHandler(reader, new NothingExpected(), new FixedClock(NOW)).execute(
      new GetOrderRemindersQuery("2030-01-17"),
    );
    expect(reader.askedSince).toEqual([new Map([["co_1", notedAt]])]);
  });
});
