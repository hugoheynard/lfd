import { purchasingWorld } from "../../../../purchase-order/application/__tests__/purchasing-doubles.js";
import {
  InMemorySeasons,
  PlannedCatalogue,
} from "../../../shared/application/__tests__/planning-doubles.js";
import { line, PE27 } from "../../domain/entities/__tests__/season-fixtures.js";
import {
  SeasonArchivedError,
  SeasonNotFoundError,
  SeasonProductArchivedError,
  SeasonProductUnknownError,
} from "../../domain/errors/season-errors.js";
import { ArchiveSeasonCommand, ArchiveSeasonHandler } from "../archive-season.js";
import { ChangeSeasonCommand, ChangeSeasonHandler } from "../change-season.js";
import { DeclareSeasonCommand, DeclareSeasonHandler } from "../declare-season.js";
import { GetSeasonHandler, GetSeasonQuery } from "../get-season.js";
import {
  RemoveSeasonProductCommand,
  RemoveSeasonProductHandler,
} from "../remove-season-product.js";
import { RestoreSeasonCommand, RestoreSeasonHandler } from "../restore-season.js";
import { SetSeasonProductCommand, SetSeasonProductHandler } from "../set-season-product.js";

function world() {
  const w = purchasingWorld();
  const seasons = new InMemorySeasons();
  const catalogue = new PlannedCatalogue([
    { sku: "TEE-M", productId: "tee", categoryId: "tees", sizeCode: "M" },
    { sku: "OLD-M", productId: "old", categoryId: "tees", sizeCode: "M", archived: true },
  ]);
  const declare = (key = "k-1") =>
    new DeclareSeasonHandler(seasons, w.journal, w.uow, w.ids, w.intents).execute(
      new DeclareSeasonCommand(PE27, "staff-1", key),
    );
  const set = (id: string, product: ReturnType<typeof line>) =>
    new SetSeasonProductHandler(seasons, catalogue.products, w.journal, w.uow).execute(
      new SetSeasonProductCommand(id, product),
    );
  return { ...w, seasons, catalogue, declare, set };
}

describe("Les gestes d'une saison", () => {
  it("se déclare une fois par intention, et l'inscrit", async () => {
    const w = world();
    const id = await w.declare();
    expect(await w.declare()).toBe(id);
    expect(w.seasons.rows.size).toBe(1);
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_season.declared",
        payload: { subjectLabel: "PE27", salesFrom: PE27.salesFrom },
      },
    ]);
  });

  it("met un produit dans l'assortiment avec ses références, même archivées, nommées au journal", async () => {
    const w = world();
    const id = await w.declare();
    await w.set(id, { ...line("tee", 100), referenceProductIds: ["old"] });
    await w.set(id, { ...line("tee", 100), referenceProductIds: ["old"] });
    expect(w.journal.facts).toHaveLength(2);
    expect(w.journal.facts[1]?.payload).toEqual({
      ...{ subjectLabel: "PE27", productId: "tee", product: "tee" },
      ...{ carryOver: false, targetPieces: 100, referenceProducts: ["old"] },
    });
  });

  it("refuse un produit ou une référence que le catalogue ignore, et un produit archivé", async () => {
    const w = world();
    const id = await w.declare();
    await expect(w.set(id, line("???"))).rejects.toThrow(SeasonProductUnknownError);
    await expect(w.set(id, { ...line("tee"), referenceProductIds: ["???"] })).rejects.toThrow(
      SeasonProductUnknownError,
    );
    await expect(w.set(id, line("old"))).rejects.toThrow(SeasonProductArchivedError);
    expect(w.seasons.rows.get(id)?.products).toEqual([]);
  });

  it("retire un produit supprimé du catalogue depuis", async () => {
    const w = world();
    const id = await w.declare();
    await w.set(id, line("tee"));
    w.catalogue.rows.length = 0;
    await new RemoveSeasonProductHandler(w.seasons, w.catalogue.products, w.journal, w.uow).execute(
      new RemoveSeasonProductCommand(id, "tee"),
    );
    expect(w.seasons.rows.get(id)?.products).toEqual([]);
  });

  it("s'archive, ne change plus, et revient ; chaque geste redit ne s'inscrit qu'une fois", async () => {
    const w = world();
    const id = await w.declare();
    const ports = [w.seasons, w.journal, w.uow] as const;
    const archive = () => new ArchiveSeasonHandler(...ports).execute(new ArchiveSeasonCommand(id));
    const restore = () => new RestoreSeasonHandler(...ports).execute(new RestoreSeasonCommand(id));
    const change = (code: string) =>
      new ChangeSeasonHandler(...ports).execute(new ChangeSeasonCommand(id, { ...PE27, code }));
    await archive();
    await archive();
    await expect(change("AH27")).rejects.toThrow(SeasonArchivedError);
    await restore();
    await restore();
    await change("AH27");
    await change("AH27");
    expect(w.journal.facts.map((fact) => fact.type)).toEqual([
      "folie_shop_season.declared",
      "folie_shop_season.archived",
      "folie_shop_season.restored",
      "folie_shop_season.details_changed",
    ]);
  });

  it("se lit avec ses produits nommés ; une inconnue est introuvable", async () => {
    const w = world();
    const id = await w.declare();
    await w.set(id, line("tee", 5));
    const read = new GetSeasonHandler(w.seasons.reader, w.catalogue.products);
    expect((await read.execute(new GetSeasonQuery(id))).products).toEqual([
      { ...line("tee", 5), productName: { fr: "tee" }, categoryId: "tees" },
    ]);
    await expect(read.execute(new GetSeasonQuery("se-9"))).rejects.toThrow(SeasonNotFoundError);
  });
});
