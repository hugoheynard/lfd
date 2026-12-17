import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { ArticleAccess, type ArticleAccessState } from "../../../domain/entities/article-access.js";
import { ArticleNotReservableError } from "../../../domain/errors/made-to-order-errors.js";
import { effectiveOrderAccess } from "../../../domain/order-access.js";
import { SetOrderAccessCommand } from "../set-order-access.command.js";
import { SetOrderAccessHandler } from "../set-order-access.handler.js";
import { InMemoryArticleAccesses } from "./article-accesses-double.js";
import { build, facts, NAME, SKU } from "./catalog-decision-doubles.js";

const NOTHING: ArticleAccessState = {
  sku: SKU,
  decided: null,
  customRecipe: false,
  hasReservations: false,
};

describe("effectiveOrderAccess — la décision, sinon le repli", () => {
  it.each([
    [null, false, false, "everyone"],
    [null, true, false, "selected_accounts"],
    [null, false, true, "selected_accounts"],
    ["everyone", true, true, "everyone"],
    ["staff_only", true, true, "staff_only"],
    ["selected_accounts", false, false, "selected_accounts"],
  ] as const)(
    "décidé %s, sur mesure %s, réservé %s → %s",
    (decided, customRecipe, hasReservations, expected) => {
      expect(effectiveOrderAccess({ decided, customRecipe, hasReservations })).toBe(expected);
    },
  );
});

describe("ArticleAccess — réserver", () => {
  it.each(["everyone", "staff_only"] as const)("refuse un article décidé « %s »", (decided) => {
    const access = ArticleAccess.reconstitute({ ...NOTHING, decided });
    expect(() => {
      access.ensureReservable();
    }).toThrow(ArticleNotReservableError);
  });

  it.each([null, "selected_accounts"] as const)("admet un article décidé « %s »", (decided) => {
    const access = ArticleAccess.reconstitute({ ...NOTHING, decided });
    expect(() => {
      access.ensureReservable();
    }).not.toThrow();
  });
});

describe("SetOrderAccessHandler — « Qui peut le commander »", () => {
  function setup(state: Partial<ArticleAccessState> = {}) {
    const doubles = build();
    const accesses = new InMemoryArticleAccesses([{ ...NOTHING, ...state }], doubles.steps);
    const handler = new SetOrderAccessHandler(
      doubles.items,
      accesses,
      doubles.events,
      doubles.uow,
      new FixedClock(new Date(0)),
    );
    return { ...doubles, accesses, handler };
  }

  it("écrit l'accès, puis le fait avec l'avant et l'après", async () => {
    const { handler, accesses, events, steps } = setup();

    await handler.execute(new SetOrderAccessCommand(SKU, "staff_only"));

    expect((await accesses.load(SKU))?.effective).toBe("staff_only");
    expect(steps).toEqual([`access:${SKU}`, "journal:catalog_item.order_access_changed"]);
    expect(facts(events)).toEqual([
      {
        type: "catalog_item.order_access_changed",
        subjectType: "catalog_item",
        subjectId: SKU,
        payload: { subjectLabel: NAME, sku: SKU, from: "everyone", to: "staff_only" },
      },
    ]);
  });

  it("confirmer ce que le repli disait garde la décision, sans fait", async () => {
    const { handler, accesses, events } = setup({ customRecipe: true });

    await handler.execute(new SetOrderAccessCommand(SKU, "selected_accounts"));

    expect((await accesses.load(SKU))?.isDecided).toBe(true);
    expect(events.factTypes()).toEqual([]);
  });
});
