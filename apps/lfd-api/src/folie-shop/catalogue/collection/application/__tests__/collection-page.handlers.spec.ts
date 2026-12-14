import { collection } from "../../domain/entities/__tests__/collection-fixtures.js";
import {
  CollectionSlugTakenError,
  UnknownCollectionCoverError,
} from "../../domain/errors/collection-errors.js";
import { ArchiveCollectionCommand, ArchiveCollectionHandler } from "../archive-collection.js";
import {
  ChangeCollectionSlugCommand,
  ChangeCollectionSlugHandler,
} from "../change-collection-slug.js";
import { DeleteCollectionCommand, DeleteCollectionHandler } from "../delete-collection.js";
import { ScheduleCollectionCommand, ScheduleCollectionHandler } from "../schedule-collection.js";
import { SetCollectionCoverCommand, SetCollectionCoverHandler } from "../set-collection-cover.js";
import { collectionWorld, type CollectionWorld } from "./collection-doubles.js";

const COVER = "https://media.test/couverture.webp";
/** Comparés entre eux seulement : la collection ne lit pas l'horloge. */
const START = new Date(0);
const END = new Date(START.getTime() + 86_400_000);

function writing(world: CollectionWorld) {
  return [world.collections, world.journal, world.uow] as const;
}

describe("ScheduleCollectionHandler", () => {
  it("journalise la fenêtre en instants ISO, et ne réécrit pas la même", async () => {
    const world = collectionWorld();
    world.collections.seed(collection());
    const handler = new ScheduleCollectionHandler(...writing(world));

    await handler.execute(new ScheduleCollectionCommand("col-1", START, END));
    await handler.execute(new ScheduleCollectionCommand("col-1", START, END));
    await expect(
      handler.execute(new ScheduleCollectionCommand("col-1", END, START)),
    ).rejects.toThrow("après son début");

    expect(world.collections.saves).toBe(1);
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Nouveautés",
      startsAt: START.toISOString(),
      endsAt: END.toISOString(),
    });
  });
});

describe("SetCollectionCoverHandler", () => {
  function handler(world: CollectionWorld) {
    return new SetCollectionCoverHandler(
      world.collections,
      world.library,
      world.journal,
      world.uow,
    );
  }

  it("demande à la médiathèque AVANT d'ouvrir la collection, puis pose la couverture", async () => {
    const world = collectionWorld();
    world.collections.seed(collection());
    world.library.deposited.add(COVER);

    await handler(world).execute(new SetCollectionCoverCommand("col-1", COVER));

    expect(world.collections.calls).toEqual(["library:1", "load:col-1", "save:col-1"]);
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Nouveautés",
      from: null,
      to: COVER,
    });
  });

  it("refuse une image absente de la médiathèque, et retire sans rien demander", async () => {
    const world = collectionWorld();
    const covered = collection();
    covered.setCover(COVER);
    world.collections.seed(covered);

    await expect(
      handler(world).execute(new SetCollectionCoverCommand("col-1", "https://media.test/x.webp")),
    ).rejects.toThrow(UnknownCollectionCoverError);
    await handler(world).execute(new SetCollectionCoverCommand("col-1", null));

    expect(world.collections.calls).toEqual(["library:1", "load:col-1", "save:col-1"]);
    expect(world.collections.rows.get("col-1")?.coverUrl).toBeNull();
  });
});

describe("ChangeCollectionSlugHandler", () => {
  it("garde l'ancienne adresse et refuse celle d'une autre collection", async () => {
    const world = collectionWorld();
    world.collections.seed(collection(), collection("ete", "col-2"));
    const handler = new ChangeCollectionSlugHandler(
      world.collections,
      world.slugs,
      world.journal,
      world.uow,
    );

    await handler.execute(new ChangeCollectionSlugCommand("col-1", "capsule"));
    await expect(handler.execute(new ChangeCollectionSlugCommand("col-1", "ete"))).rejects.toThrow(
      CollectionSlugTakenError,
    );

    expect(world.collections.rows.get("col-1")).toMatchObject({
      slug: "capsule",
      formerSlugs: ["nouveautes"],
    });
    expect(world.journal.facts.map((fact) => fact.payload)).toEqual([
      { subjectLabel: "Nouveautés", from: "nouveautes", to: "capsule" },
    ]);
  });
});

describe("Archiver, restaurer, supprimer", () => {
  it("archiver deux fois n'écrit qu'une fois ; supprimer hors archive est refusé", async () => {
    const world = collectionWorld();
    world.collections.seed(collection());
    const archive = new ArchiveCollectionHandler(...writing(world));
    const remove = new DeleteCollectionHandler(...writing(world));

    await expect(remove.execute(new DeleteCollectionCommand("col-1"))).rejects.toThrow(
      "n'est pas archivée",
    );
    await archive.execute(new ArchiveCollectionCommand("col-1"));
    await archive.execute(new ArchiveCollectionCommand("col-1"));
    await remove.execute(new DeleteCollectionCommand("col-1"));

    expect(world.collections.rows.get("col-1")?.status).toBe("deleted");
    expect(world.journal.types()).toEqual([
      "folie_shop_collection.archived",
      "folie_shop_collection.deleted",
    ]);
  });
});
