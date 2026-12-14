import { TicketDesk } from "../../../product/application/__tests__/presentation-doubles.js";
import { collection } from "../../domain/entities/__tests__/collection-fixtures.js";
import { CollectionMediaCarriers } from "../../media/collection-media-carriers.js";
import { collectionWorld } from "./collection-doubles.js";

const OLD = "https://media.test/ancienne.webp";
const NEW = "https://media.test/nouvelle.webp";

/** Une collection en service et une archivée qui montrent OLD, une supprimée aussi. */
function world() {
  const base = collectionWorld();
  const live = collection("nouveautes", "col-1");
  live.setCover(OLD);
  const archived = collection("ete", "col-2");
  archived.setCover(OLD);
  archived.archive();
  const gone = collection("noel", "col-3");
  gone.setCover(OLD);
  gone.archive();
  gone.delete();
  base.collections.seed(live, archived, gone);
  const carriers = new CollectionMediaCarriers(base.images, base.collections);
  return { ...base, carriers };
}

describe("CollectionMediaCarriers", () => {
  it("compte les collections, archivée comprise, supprimée non", async () => {
    const { carriers } = world();

    expect(await carriers.usesOf([OLD, NEW])).toEqual(new Map([[OLD, 2]]));
  });

  it("nomme les collections sous la nature des collections de la Folie Shop", async () => {
    const { carriers } = world();

    expect(await carriers.carriersOf(OLD)).toEqual([
      { kind: "folie_shop_collection", id: "col-1", label: "Nouveautés" },
      { kind: "folie_shop_collection", id: "col-2", label: "Nouveautés" },
    ]);
    expect(await carriers.carriersOf(NEW)).toEqual([]);
  });

  it("repointe par l'agrégat, archivée comprise, sans écrire de fait", async () => {
    const { carriers, collections, journal } = world();
    const ticket = new TicketDesk().untraced("test");

    expect(
      await carriers.repoint({ from: OLD, to: NEW, staffId: "staff-1", at: new Date(0) }, ticket),
    ).toBe(2);

    expect(collections.rows.get("col-1")?.coverUrl).toBe(NEW);
    expect(collections.rows.get("col-2")).toMatchObject({ coverUrl: NEW, status: "archived" });
    expect(collections.rows.get("col-3")?.coverUrl).toBe(OLD);
    expect(journal.facts).toEqual([]);
  });
});
