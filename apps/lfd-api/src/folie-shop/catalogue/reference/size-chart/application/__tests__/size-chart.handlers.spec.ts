import { IntentKeyReusedError } from "../../../../../../platform/intent/intent-errors.js";
import {
  SizeChartNotArchivedError,
  SizeChartNotFoundError,
  SizeCodeTakenError,
} from "../../domain/errors/size-chart-errors.js";
import { AddSizeCommand, AddSizeHandler } from "../add-size.js";
import { ArchiveSizeChartCommand, ArchiveSizeChartHandler } from "../archive-size-chart.js";
import { DeclareSizeChartCommand, DeclareSizeChartHandler } from "../declare-size-chart.js";
import { DeleteSizeChartCommand, DeleteSizeChartHandler } from "../delete-size-chart.js";
import { RenameSizeChartCommand, RenameSizeChartHandler } from "../rename-size-chart.js";
import { ReorderSizesCommand, ReorderSizesHandler } from "../reorder-sizes.js";
import { RestoreSizeChartCommand, RestoreSizeChartHandler } from "../restore-size-chart.js";
import { RestoreSizeCommand, RestoreSizeHandler } from "../restore-size.js";
import { RetireSizeCommand, RetireSizeHandler } from "../retire-size.js";
import {
  SetSizeMeasurementsCommand,
  SetSizeMeasurementsHandler,
} from "../set-size-measurements.js";
import { adultChart, sizeChartWorld } from "./size-chart-doubles.js";

const KEY = "0b7f6f0e-8a52-4c1e-9d43-0d8e5f0a1b2c";

function seeded() {
  const world = sizeChartWorld();
  world.charts.seed(adultChart());
  return world;
}

describe("DeclareSizeChartHandler", () => {
  const payload = { name: { fr: "Adulte" }, sizes: [{ code: "S" }, { code: "M" }] };

  it("déclare la grille, frappe les identifiants et journalise le fait", async () => {
    const world = sizeChartWorld();
    const handler = new DeclareSizeChartHandler(
      world.charts,
      world.journal,
      world.uow,
      world.ids,
      world.intents,
    );

    const id = await handler.execute(new DeclareSizeChartCommand(payload, "staff-1", KEY));

    expect(id).toBe("fs_000001");
    expect(world.charts.rows.get(id)?.sizes.map((s) => [s.id, s.code])).toEqual([
      ["fs_000002", "S"],
      ["fs_000003", "M"],
    ]);
    expect(world.journal.facts).toEqual([
      {
        type: "folie_shop_size_chart.declared",
        subjectType: "folie_shop_size_chart",
        subjectId: id,
        payload: { subjectLabel: "Adulte", count: 2 },
      },
    ]);
  });

  it("rejouée avec la même clé, rend la même grille sans en créer une seconde", async () => {
    const world = sizeChartWorld();
    const handler = new DeclareSizeChartHandler(
      world.charts,
      world.journal,
      world.uow,
      world.ids,
      world.intents,
    );

    const first = await handler.execute(new DeclareSizeChartCommand(payload, "staff-1", KEY));
    const replay = await handler.execute(new DeclareSizeChartCommand(payload, "staff-1", KEY));

    expect(replay).toBe(first);
    expect(world.charts.rows.size).toBe(1);
    expect(world.journal.facts).toHaveLength(1);
  });

  it("refuse la même clé sur un autre contenu", async () => {
    const world = sizeChartWorld();
    const handler = new DeclareSizeChartHandler(
      world.charts,
      world.journal,
      world.uow,
      world.ids,
      world.intents,
    );
    await handler.execute(new DeclareSizeChartCommand(payload, "staff-1", KEY));

    await expect(
      handler.execute(
        new DeclareSizeChartCommand({ ...payload, name: { fr: "Bébé" } }, "staff-1", KEY),
      ),
    ).rejects.toThrow(IntentKeyReusedError);
  });

  it("n'écrit rien si le journal tombe", async () => {
    const world = sizeChartWorld(new Error("journal en panne"));
    const handler = new DeclareSizeChartHandler(
      world.charts,
      world.journal,
      world.uow,
      world.ids,
      world.intents,
    );

    await expect(
      handler.execute(new DeclareSizeChartCommand(payload, "staff-1", KEY)),
    ).rejects.toThrow("journal en panne");
  });
});

describe("les gestes sur une grille", () => {
  it("renomme et journalise l'avant et l'après", async () => {
    const world = seeded();
    await new RenameSizeChartHandler(world.charts, world.journal, world.uow).execute(
      new RenameSizeChartCommand("chart-1", { fr: "Adulte unisexe" }),
    );

    expect(world.charts.rows.get("chart-1")?.name).toEqual({ fr: "Adulte unisexe" });
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Adulte unisexe",
      from: "Adulte",
      to: "Adulte unisexe",
    });
  });

  it("n'écrit ni ne journalise un renommage qui ne change rien", async () => {
    const world = seeded();
    await new RenameSizeChartHandler(world.charts, world.journal, world.uow).execute(
      new RenameSizeChartCommand("chart-1", { fr: "Adulte" }),
    );

    expect(world.charts.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("ajoute une taille avec un identifiant frappé", async () => {
    const world = seeded();
    await new AddSizeHandler(world.charts, world.journal, world.uow, world.ids).execute(
      new AddSizeCommand("chart-1", { code: " XL ", after: "L" }),
    );

    const sizes = world.charts.rows.get("chart-1")?.sizes ?? [];
    expect(sizes.map((s) => [s.id, s.code])).toContainEqual(["fs_000001", "XL"]);
    expect(world.journal.types()).toEqual(["folie_shop_size_chart.size_added"]);
    expect(world.journal.facts[0]?.payload).toEqual({ subjectLabel: "Adulte", code: "XL" });
  });

  it("refuse un code déjà pris sans rien écrire", async () => {
    const world = seeded();
    const handler = new AddSizeHandler(world.charts, world.journal, world.uow, world.ids);

    await expect(handler.execute(new AddSizeCommand("chart-1", { code: "M" }))).rejects.toThrow(
      SizeCodeTakenError,
    );
    expect(world.charts.saves).toBe(0);
  });

  it("range les tailles et journalise l'ancien et le nouvel ordre", async () => {
    const world = seeded();
    await new ReorderSizesHandler(world.charts, world.journal, world.uow).execute(
      new ReorderSizesCommand("chart-1", ["L", "M", "S"]),
    );

    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Adulte",
      from: "S, M, L",
      to: "L, M, S",
    });
  });

  it("retire puis restaure une taille, un fait chacun, rien sur un geste déjà fait", async () => {
    const world = seeded();
    const retire = new RetireSizeHandler(world.charts, world.journal, world.uow);
    const restore = new RestoreSizeHandler(world.charts, world.journal, world.uow);

    await retire.execute(new RetireSizeCommand("chart-1", "M"));
    await retire.execute(new RetireSizeCommand("chart-1", "M"));
    await restore.execute(new RestoreSizeCommand("chart-1", "M"));

    expect(world.journal.types()).toEqual([
      "folie_shop_size_chart.size_retired",
      "folie_shop_size_chart.size_restored",
    ]);
  });

  it("pose le guide des mesures et compte les mesures au journal", async () => {
    const world = seeded();
    await new SetSizeMeasurementsHandler(world.charts, world.journal, world.uow).execute(
      new SetSizeMeasurementsCommand("chart-1", "M", [
        { name: { fr: "Tour de poitrine" }, minMm: 960, maxMm: 1000 },
        { name: { fr: "Longueur" }, minMm: 720 },
      ]),
    );

    const m = world.charts.rows.get("chart-1")?.sizes[1];
    expect(m?.measurements.map((x) => [x.minMm, x.maxMm])).toEqual([
      [960, 1000],
      [720, 720],
    ]);
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Adulte",
      code: "M",
      count: 2,
    });
  });

  it("archive, restaure, archive et supprime — un fait par geste", async () => {
    const world = seeded();
    const archive = new ArchiveSizeChartHandler(world.charts, world.journal, world.uow);
    const restore = new RestoreSizeChartHandler(world.charts, world.journal, world.uow);
    const remove = new DeleteSizeChartHandler(world.charts, world.journal, world.uow);

    await archive.execute(new ArchiveSizeChartCommand("chart-1"));
    await restore.execute(new RestoreSizeChartCommand("chart-1"));
    await archive.execute(new ArchiveSizeChartCommand("chart-1"));
    await remove.execute(new DeleteSizeChartCommand("chart-1"));

    expect(world.charts.rows.get("chart-1")?.status).toBe("deleted");
    expect(world.journal.types()).toEqual([
      "folie_shop_size_chart.archived",
      "folie_shop_size_chart.restored",
      "folie_shop_size_chart.archived",
      "folie_shop_size_chart.deleted",
    ]);
  });

  it("refuse de supprimer une grille en service", async () => {
    const world = seeded();

    await expect(
      new DeleteSizeChartHandler(world.charts, world.journal, world.uow).execute(
        new DeleteSizeChartCommand("chart-1"),
      ),
    ).rejects.toThrow(SizeChartNotArchivedError);
  });

  it("tient une grille supprimée ou inconnue pour absente (404)", async () => {
    const world = seeded();
    const archive = new ArchiveSizeChartHandler(world.charts, world.journal, world.uow);
    await archive.execute(new ArchiveSizeChartCommand("chart-1"));
    await new DeleteSizeChartHandler(world.charts, world.journal, world.uow).execute(
      new DeleteSizeChartCommand("chart-1"),
    );

    await expect(
      new RestoreSizeChartHandler(world.charts, world.journal, world.uow).execute(
        new RestoreSizeChartCommand("chart-1"),
      ),
    ).rejects.toThrow(SizeChartNotFoundError);
    await expect(archive.execute(new ArchiveSizeChartCommand("inconnue"))).rejects.toThrow(
      SizeChartNotFoundError,
    );
  });
});
