import { OpenStopOrdersReader } from "../../../../../../delivery/channels/commerce/index.js";
import { FixedPendingProposals } from "../../../../application/commands/__tests__/monthly-invoice-doubles.js";
import {
  InHouseMonthInvalidError,
  InHouseOfferedValueIncoherentError,
} from "../../../domain/errors/in-house-pointage-errors.js";
import {
  InHouseOrdersReader,
  type InHouseOrder,
} from "../../../domain/ports/in-house-orders.reader.js";
import {
  LivePointagesReader,
  type LivePointage,
} from "../../../domain/ports/live-pointages.reader.js";
import { PayerTradeNamesReader } from "../../../domain/ports/payer-trade-names.reader.js";
import { ListedEngagements, MemoryOpenDrafts } from "../../__tests__/draft-doubles.js";
import { LiveDrafts } from "../../services/live-drafts.js";
import { GetInHousePointageHandler } from "../get-in-house-pointage.handler.js";
import { GetInHousePointageQuery } from "../get-in-house-pointage.query.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const POINTED_AT = new Date(1_900_000_000_000);

function interne(id: string, overrides: Partial<InHouseOrder> = {}): InHouseOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_b",
    restaurantCompanyId: "c_b",
    servedOn: "2026-03-10",
    receivedOn: "2026-03-10",
    offeredValueCents: 4_200,
    offeredVatCents: 220,
    offeredVatShares: [{ rate: 5.5, amountCents: 220 }],
    ...overrides,
  };
}

class FixedInHouse extends InHouseOrdersReader {
  orders: InHouseOrder[] = [];
  readonly windows: string[] = [];
  servedBetween(fromDay: string, toDay: string): Promise<readonly InHouseOrder[]> {
    this.windows.push(`${fromDay}..${toDay}`);
    return Promise.resolve(this.orders);
  }
}

class Names extends PayerTradeNamesReader {
  tradeNamesOf(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map());
  }
  namesOf(ids: readonly string[]) {
    const all = new Map([
      ["c_a", { tradeName: "Alpha", legalName: "SAS A" }],
      ["c_b", { tradeName: null, legalName: "Bistrot B" }],
      ["c_site", { tradeName: "Annexe", legalName: "SAS Site" }],
    ]);
    return Promise.resolve(new Map([...all].filter(([id]) => ids.includes(id))));
  }
}

class Live extends LivePointagesReader {
  rows: LivePointage[] = [];
  liveOf(ids: readonly string[]): Promise<readonly LivePointage[]> {
    return Promise.resolve(this.rows.filter((row) => ids.includes(row.orderId)));
  }
}

class Stops extends OpenStopOrdersReader {
  ids: string[] = [];
  orderIdsServedBetween(): Promise<readonly string[]> {
    return Promise.resolve(this.ids);
  }
}

function harness() {
  const inHouse = new FixedInHouse();
  const live = new Live();
  const proposals = new FixedPendingProposals();
  const stops = new Stops();
  const handler = new GetInHousePointageHandler(
    inHouse,
    new Names(),
    live,
    proposals,
    stops,
    new LiveDrafts(new MemoryOpenDrafts(new Map()), new ListedEngagements()),
  );
  return {
    inHouse,
    live,
    proposals,
    stops,
    read: (month = "2026-03") => handler.execute(new GetInHousePointageQuery(month)),
  };
}

describe("GetInHousePointage — les restaurants d'un mois", () => {
  it("lit le mois civil, range un restaurant par carte, trié par nom", async () => {
    const h = harness();
    h.inHouse.orders = [
      interne("1"),
      interne("2", { companyId: "c_a", restaurantCompanyId: "c_a" }),
    ];

    const view = await h.read();

    expect(h.inHouse.windows).toEqual(["2026-03-01..2026-04-01"]);
    expect(view.month).toBe("2026-03");
    expect(view.restaurants.map((r) => r.tradeName ?? r.legalName)).toEqual(["Alpha", "Bistrot B"]);
  });

  it("donne à chaque commande la forme d'un bon à zéro, son pointage, ses écarts, et compte « à pointer »", async () => {
    const h = harness();
    h.inHouse.orders = [
      interne("1"),
      interne("2", { receivedOn: null }),
      interne("3", { companyId: "c_site" }),
    ];
    h.live.rows = [{ orderId: "1", pointedAt: POINTED_AT, pointedByStaffId: "fiche", note: "ok" }];
    h.stops.ids = ["3"];
    h.proposals.pending.set("3", POINTED_AT);

    const [restaurant] = (await h.read()).restaurants;

    expect(restaurant).toMatchObject({ companyId: "c_b", legalName: "Bistrot B", toPoint: 2 });
    expect(restaurant?.orders).toEqual([
      expect.objectContaining({
        orderId: "1",
        totalCents: 0,
        heldForPointage: false,
        servedOn: "2026-03-10",
        offeredValueCents: 4_200,
        gaps: [],
        pointage: { pointedAt: POINTED_AT.toISOString(), pointedByStaffId: "fiche", note: "ok" },
        site: null,
      }),
      expect.objectContaining({ orderId: "2", gaps: ["delivery_unknown"], pointage: null }),
      expect.objectContaining({
        orderId: "3",
        gaps: ["open_stop", "proposal_pending"],
        site: { tradeName: "Annexe", legalName: "SAS Site" },
      }),
    ]);
  });

  it("porte par commande sa TVA, et par restaurant le total du mois : HT, TVA par taux, TTC", async () => {
    const h = harness();
    h.inHouse.orders = [
      interne("1"),
      interne("2", {
        offeredValueCents: 1_200,
        offeredVatCents: 200,
        offeredVatShares: [{ rate: 20, amountCents: 200 }],
      }),
      interne("3", { companyId: "c_a", restaurantCompanyId: "c_a" }),
    ];

    const [alpha, bistrot] = (await h.read()).restaurants;

    expect(bistrot?.orders[1]).toMatchObject({
      offeredValueCents: 1_200,
      offeredVatCents: 200,
      offeredVatByRate: [{ rate: 20, vatCents: 200 }],
    });
    expect(bistrot?.monthValue).toEqual({
      htCents: 5_400 - 420,
      vatByRate: [
        { rate: 5.5, vatCents: 220 },
        { rate: 20, vatCents: 200 },
      ],
      ttcCents: 5_400,
    });
    expect(alpha?.monthValue).toEqual({
      htCents: 3_980,
      vatByRate: [{ rate: 5.5, vatCents: 220 }],
      ttcCents: 4_200,
    });
  });

  it("refuse le mois plutôt que d'y montrer un total faux, si une valeur gardée manque", async () => {
    const h = harness();
    h.inHouse.orders = [interne("1", { offeredVatShares: null })];

    await expect(h.read()).rejects.toThrow(InHouseOfferedValueIncoherentError);
  });

  it("un mois sans interne : aucune carte, aucune autre lecture", async () => {
    const h = harness();

    expect(await h.read()).toEqual({ month: "2026-03", restaurants: [] });
  });

  it("refuse un mois mal écrit", async () => {
    await expect(harness().read("mars")).rejects.toThrow(InHouseMonthInvalidError);
  });
});
