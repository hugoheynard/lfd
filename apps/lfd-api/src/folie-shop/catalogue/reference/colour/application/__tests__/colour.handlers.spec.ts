import {
  ColourNameTakenError,
  ColourNotArchivedError,
  ColourNotFoundError,
  InvalidHexColourError,
} from "../../domain/errors/colour-errors.js";
import { ArchiveColourCommand, ArchiveColourHandler } from "../archive-colour.js";
import { ChangeColourHexCommand, ChangeColourHexHandler } from "../change-colour-hex.js";
import { DeclareColourCommand, DeclareColourHandler } from "../declare-colour.js";
import { DeleteColourCommand, DeleteColourHandler } from "../delete-colour.js";
import { RenameColourCommand, RenameColourHandler } from "../rename-colour.js";
import { RestoreColourCommand, RestoreColourHandler } from "../restore-colour.js";
import { black, colourWorld } from "./colour-doubles.js";

function declareHandler(world: ReturnType<typeof colourWorld>) {
  return new DeclareColourHandler(
    world.colours,
    world.holders,
    world.journal,
    world.uow,
    world.ids,
  );
}

describe("DeclareColourHandler", () => {
  it("déclare la couleur et journalise sa pastille", async () => {
    const world = colourWorld();

    const id = await declareHandler(world).execute(
      new DeclareColourCommand({ name: { fr: "Vert sapin" }, hex: "#1b4d3e" }),
    );

    expect(world.colours.rows.get(id)).toEqual({
      id,
      name: { fr: "Vert sapin" },
      hex: "#1B4D3E",
      status: "active",
    });
    expect(world.journal.facts).toEqual([
      {
        type: "folie_shop_colour.declared",
        subjectType: "folie_shop_colour",
        subjectId: id,
        payload: { subjectLabel: "Vert sapin", value: "#1B4D3E" },
      },
    ]);
  });

  it("refuse un nom déjà porté, casse et accents compris, sans rien écrire", async () => {
    const world = colourWorld();
    world.colours.seed(ecru());

    await expect(
      declareHandler(world).execute(
        new DeclareColourCommand({ name: { fr: "ECRU" }, hex: "#F0EAD6" }),
      ),
    ).rejects.toThrow(
      "La couleur « ECRU » existe déjà : modifiez-la plutôt que d'en créer une autre.",
    );
    expect(world.colours.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("refuse le nom d'une couleur archivée, et dit de la restaurer", async () => {
    const world = colourWorld();
    const archived = black();
    archived.archive();
    world.colours.seed(archived);

    await expect(
      declareHandler(world).execute(
        new DeclareColourCommand({ name: { fr: "Noir" }, hex: "#000000" }),
      ),
    ).rejects.toThrow(/archivée : restaurez-la/u);
  });

  it("laisse reprendre le nom d'une couleur supprimée", async () => {
    const world = colourWorld();
    const gone = black();
    gone.archive();
    gone.delete();
    world.colours.seed(gone);

    await expect(
      declareHandler(world).execute(
        new DeclareColourCommand({ name: { fr: "Noir" }, hex: "#000000" }),
      ),
    ).resolves.toBe("fs_000001");
  });

  it("refuse un hex mal formé", async () => {
    await expect(
      declareHandler(colourWorld()).execute(
        new DeclareColourCommand({ name: { fr: "Noir" }, hex: "#12" }),
      ),
    ).rejects.toThrow(InvalidHexColourError);
  });
});

/** Une couleur « Écru », déclarée par le domaine. */
function ecru() {
  const colour = black("c-ecru");
  colour.rename({ fr: "Écru" });
  return colour;
}

describe("les gestes sur une couleur", () => {
  it("renomme vers un nom libre et journalise l'avant et l'après", async () => {
    const world = colourWorld();
    world.colours.seed(black());

    await new RenameColourHandler(world.colours, world.holders, world.journal, world.uow).execute(
      new RenameColourCommand("c-black", { fr: "Noir charbon" }),
    );

    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Noir charbon",
      from: "Noir",
      to: "Noir charbon",
    });
  });

  it("refuse de renommer vers le nom d'une autre couleur", async () => {
    const world = colourWorld();
    world.colours.seed(black());
    world.colours.seed(ecru());

    await expect(
      new RenameColourHandler(world.colours, world.holders, world.journal, world.uow).execute(
        new RenameColourCommand("c-black", { fr: "ecru" }),
      ),
    ).rejects.toThrow(ColourNameTakenError);
    expect(world.colours.saves).toBe(0);
  });

  it("change la pastille ; la même pastille ne s'écrit pas", async () => {
    const world = colourWorld();
    world.colours.seed(black());
    const handler = new ChangeColourHexHandler(world.colours, world.journal, world.uow);

    await handler.execute(new ChangeColourHexCommand("c-black", "#1a1a1a"));
    await handler.execute(new ChangeColourHexCommand("c-black", "#000000"));

    expect(world.journal.facts).toEqual([
      {
        type: "folie_shop_colour.hex_changed",
        subjectType: "folie_shop_colour",
        subjectId: "c-black",
        payload: { subjectLabel: "Noir", from: "#1A1A1A", to: "#000000" },
      },
    ]);
  });

  it("archive, restaure, archive et supprime — un fait par geste", async () => {
    const world = colourWorld();
    world.colours.seed(black());
    const archive = new ArchiveColourHandler(world.colours, world.journal, world.uow);

    await archive.execute(new ArchiveColourCommand("c-black"));
    await new RestoreColourHandler(world.colours, world.journal, world.uow).execute(
      new RestoreColourCommand("c-black"),
    );
    await archive.execute(new ArchiveColourCommand("c-black"));
    await new DeleteColourHandler(world.colours, world.journal, world.uow).execute(
      new DeleteColourCommand("c-black"),
    );

    expect(world.journal.types()).toEqual([
      "folie_shop_colour.archived",
      "folie_shop_colour.restored",
      "folie_shop_colour.archived",
      "folie_shop_colour.deleted",
    ]);
    expect(world.colours.rows.get("c-black")?.status).toBe("deleted");
  });

  it("refuse de supprimer une couleur en service, et tient une supprimée pour absente", async () => {
    const world = colourWorld();
    world.colours.seed(black());
    const remove = new DeleteColourHandler(world.colours, world.journal, world.uow);

    await expect(remove.execute(new DeleteColourCommand("c-black"))).rejects.toThrow(
      ColourNotArchivedError,
    );
    await new ArchiveColourHandler(world.colours, world.journal, world.uow).execute(
      new ArchiveColourCommand("c-black"),
    );
    await remove.execute(new DeleteColourCommand("c-black"));
    await expect(remove.execute(new DeleteColourCommand("c-black"))).rejects.toThrow(
      ColourNotFoundError,
    );
  });
});
