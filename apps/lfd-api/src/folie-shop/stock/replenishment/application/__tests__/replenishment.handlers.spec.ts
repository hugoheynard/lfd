import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import {
  ProductSkusReader,
  SellableVariantsReader,
  type Sellability,
} from "../../../../catalogue/channels/index.js";
import { RecordingGestureLock } from "../../../cycle-count/application/__tests__/cycle-count-doubles.js";
import { transferWorld } from "../../../transfer/application/__tests__/transfer-doubles.js";
import { TransferDrafter } from "../../../transfer/application/transfer-drafter.js";
import { HostedRouteError } from "../../../transfer/domain/errors/transfer-errors.js";
import {
  ReplenishmentRule,
  type ReplenishmentRuleSnapshot,
} from "../../domain/entities/replenishment-rule.js";
import {
  DuplicateReplenishmentSkuError,
  InvalidReplenishmentLevelsError,
  NotAPointOfSaleError,
  NothingToReplenishError,
  ProductWithoutVariantsError,
  UnknownReplenishmentSkuError,
} from "../../domain/errors/replenishment-errors.js";
import {
  ReplenishmentNeedsReader,
  type ReplenishmentNeeds,
} from "../../domain/ports/replenishment-needs.reader.js";
import { ReplenishmentRuleRepository } from "../../domain/ports/replenishment-rule.repository.js";
import {
  DraftReplenishmentTransferCommand,
  DraftReplenishmentTransferHandler,
} from "../draft-replenishment-transfer.js";
import { GetReplenishmentProposalHandler } from "../get-replenishment-proposal.js";
import { ReplenishmentRuleBook } from "../replenishment-rule-book.js";
import { SetProductReplenishmentHandler } from "../set-product-replenishment.js";
import { SetReplenishmentRulesHandler } from "../set-replenishment-rules.js";
import { WithdrawReplenishmentRulesHandler } from "../withdraw-replenishment-rules.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

class InMemoryRules extends ReplenishmentRuleRepository {
  readonly rows = new Map<string, ReplenishmentRuleSnapshot>();

  loadMany(
    locationId: string,
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, ReplenishmentRule>> {
    const found = [...this.rows.values()].filter(
      (row) => row.locationId === locationId && skus.includes(row.sku),
    );
    return Promise.resolve(
      new Map(found.map((row) => [row.sku, ReplenishmentRule.rehydrate(row)])),
    );
  }

  saveMany(rules: readonly ReplenishmentRule[]): Promise<void> {
    for (const row of rules.map((rule) => rule.toPersistence())) {
      this.rows.set(`${row.locationId}|${row.sku}`, row);
    }
    return Promise.resolve();
  }
}

class OneProduct extends ProductSkusReader {
  activeSkusOf(productId: string): Promise<readonly string[]> {
    return Promise.resolve(productId === "p" ? ["CAP", "TEE"] : []);
  }
}

class KnownVariants extends SellableVariantsReader {
  sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    const sellable = { active: true, productPublished: true, sellable: true };
    const known = skus.filter((sku) => ["TEE", "CAP"].includes(sku));
    return Promise.resolve(new Map(known.map((sku) => [sku, sellable])));
  }
}

/** Une boutique vide, dix pièces à l'entrepôt ; ce qui est au brouillon se retranche, comme la requête. */
class NeedsLessDrafts extends ReplenishmentNeedsReader {
  constructor(private readonly transfers: ReturnType<typeof transferWorld>["transfers"]) {
    super();
  }

  read(): Promise<ReplenishmentNeeds> {
    const drafted = [...this.transfers.rows.values()]
      .filter((row) => row.status === "draft" && row.destinationId === "s")
      .flatMap((row) => row.lines)
      .reduce((sum, line) => sum + line.quantity, 0);
    const shelf = { locationId: "s", locationName: "Boutique", locationKind: "shop" } as const;
    const levels = { sku: "TEE", minimum: 3, target: 6, available: 0, incoming: 0 };
    return Promise.resolve({
      short: [{ ...shelf, ...levels, hostId: null, drafted }],
      offers: [{ warehouseId: "w", warehouseName: "Entrepôt", sku: "TEE", pieces: 10 - drafted }],
      truncated: false,
    });
  }
}

function world() {
  const w = transferWorld();
  const rules = new InMemoryRules();
  const book = new ReplenishmentRuleBook(
    rules,
    w.locations,
    w.journal,
    w.uow,
    new InMemoryVirtualKits(),
  );
  const needs = new NeedsLessDrafts(w.transfers);
  const drafter = new TransferDrafter(
    ...([w.transfers, w.locations, w.numbering, w.journal, w.ids, w.clock] as const),
    new InMemoryVirtualKits(),
  );
  const lock = new RecordingGestureLock();
  const draft = new DraftReplenishmentTransferHandler(
    ...([needs, w.locations, drafter, lock, w.uow, w.intents] as const),
  );
  return {
    ...{ ...w, rules, needs, lock },
    set: new SetReplenishmentRulesHandler(book, new KnownVariants()),
    setProduct: new SetProductReplenishmentHandler(book, new OneProduct()),
    withdraw: new WithdrawReplenishmentRulesHandler(rules, w.locations, w.journal, w.uow, w.clock),
    draft: (key: string, destinationLocationId = "s") =>
      draft.execute(
        new DraftReplenishmentTransferCommand(
          { originLocationId: "w", destinationLocationId },
          "ana",
          key,
        ),
      ),
  };
}

describe("poser des seuils", () => {
  it("pour un produit : toutes ses déclinaisons, un seul fait, et rien la seconde fois", async () => {
    const w = world();
    const command = { locationId: "s", productId: "p", minimum: 2, target: 5 };
    await w.setProduct.execute(command);
    await w.setProduct.execute(command);
    expect([...w.rules.rows.keys()]).toEqual(["s|CAP", "s|TEE"]);
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_stock.replenishment_set",
        payload: { lines: [{ sku: "CAP", minimumPieces: 2, targetPieces: 5 }, { sku: "TEE" }] },
      },
    ]);
  });

  it("seuls les seuils changés s'écrivent ; un retiré revient", async () => {
    const w = world();
    const lines = [
      { sku: "TEE", minimum: 2, target: 5 },
      { sku: "CAP", minimum: 1, target: 1 },
    ];
    await w.set.execute({ locationId: "s", lines });
    await w.withdraw.execute({ locationId: "s", skus: ["TEE", "JAMAIS"] });
    await w.withdraw.execute({ locationId: "s", skus: ["TEE"] });
    expect(w.rules.rows.get("s|TEE")?.withdrawnAt).not.toBeNull();
    await w.set.execute({ locationId: "s", lines });
    expect(w.rules.rows.get("s|TEE")?.withdrawnAt).toBeNull();
    expect(w.journal.facts.map(({ type, payload }) => [type, payload])).toMatchObject([
      ["folie_shop_stock.replenishment_set", { lines: [{ sku: "TEE" }, { sku: "CAP" }] }],
      ["folie_shop_stock.replenishment_withdrawn", { skus: ["TEE"] }],
      ["folie_shop_stock.replenishment_set", { lines: [{ sku: "TEE" }] }],
    ]);
  });

  it("refuse tout le lot pour une seule ligne fausse", async () => {
    const w = world();
    const set = (locationId: string, lines: readonly { sku: string; minimum?: number }[]) =>
      w.set.execute({
        locationId,
        lines: lines.map((line) => ({ minimum: 1, target: 2, ...line })),
      });
    await expect(set("s", [{ sku: "TEE" }, { sku: "FAUTE" }])).rejects.toThrow(
      UnknownReplenishmentSkuError,
    );
    await expect(set("s", [{ sku: "TEE" }, { sku: "TEE" }])).rejects.toThrow(
      DuplicateReplenishmentSkuError,
    );
    await expect(set("s", [{ sku: "TEE" }, { sku: "CAP", minimum: 3 }])).rejects.toThrow(
      InvalidReplenishmentLevelsError,
    );
    await expect(set("w", [{ sku: "TEE" }])).rejects.toThrow(NotAPointOfSaleError);
    const unknown = { locationId: "s", productId: "absent", minimum: 1, target: 2 };
    await expect(w.setProduct.execute(unknown)).rejects.toThrow(ProductWithoutVariantsError);
    expect(w.rules.rows.size).toBe(0);
    expect(w.journal.facts).toEqual([]);
  });
});

describe("la proposition et son brouillon", () => {
  it("nomme les articles et les trajets", async () => {
    const { needs } = world();
    const view = await new GetReplenishmentProposalHandler(
      needs,
      new KnownArticles("TEE"),
    ).execute();
    expect(view).toMatchObject({
      routes: [
        {
          ...{ kind: "transfer", origin: { id: "w" }, destination: { id: "s" } },
          lines: [{ sku: "TEE", quantity: 6, article: { productId: "p-TEE" } }],
        },
      ],
      ...{ unmet: [], truncated: false },
    });
  });

  it("crée un brouillon, une fois par intention ; une autre intention n'a plus rien à prendre", async () => {
    const w = world();
    const id = await w.draft("k1");
    expect(await w.draft("k1")).toBe(id);
    expect(w.transfers.rows.get(id)).toMatchObject({
      ...{ status: "draft", originId: "w", destinationId: "s" },
      lines: [{ sku: "TEE", quantity: 6 }],
    });
    await expect(w.draft("k2")).rejects.toThrow(NothingToReplenishError);
    expect(w.transfers.rows.size).toBe(1);
    expect(w.journal.types()).toEqual(["folie_shop_transfer.drafted"]);
    expect(w.lock.held).toEqual(["replenishment", "replenishment"]);
  });

  it("vers l'en-ligne hébergé, renvoie à l'allocation", async () => {
    await expect(world().draft("k", "o")).rejects.toThrow(HostedRouteError);
  });
});
