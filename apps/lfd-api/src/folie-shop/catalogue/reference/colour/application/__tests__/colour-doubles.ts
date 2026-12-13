import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../../platform/journal/__tests__/recording-journal.js";
import { Colour, type ColourSnapshot } from "../../domain/entities/colour.js";
import { ColourNameHolders } from "../../domain/ports/colour-name-holders.js";
import { ColourRepository } from "../../domain/ports/colour.repository.js";
import { colourNameKey, type ColourNameHolder } from "../../domain/services/colour-name.js";

/**
 * Dépôt ET lecteur d'unicité en mémoire, sur les mêmes lignes : le doublé
 * CALCULE qui porte un nom au lieu de le simuler, sans quoi la règle
 * d'unicité serait verte quoi qu'il arrive.
 */
export class InMemoryColours extends ColourRepository {
  readonly rows = new Map<string, ColourSnapshot>();
  saves = 0;

  load(id: string): Promise<Colour | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Colour.rehydrate(row));
  }

  save(colour: Colour): Promise<void> {
    this.saves += 1;
    this.rows.set(colour.id, colour.toPersistence());
    return Promise.resolve();
  }

  seed(colour: Colour): void {
    this.rows.set(colour.id, colour.toPersistence());
  }
}

export class InMemoryColourNameHolders extends ColourNameHolders {
  constructor(private readonly colours: InMemoryColours) {
    super();
  }

  holderOf(nameKey: string): Promise<ColourNameHolder | null> {
    for (const row of this.colours.rows.values()) {
      if (row.status !== "deleted" && colourNameKey(row.name) === nameKey) {
        return Promise.resolve({ id: row.id, status: row.status });
      }
    }
    return Promise.resolve(null);
  }
}

export function black(id = "c-black"): Colour {
  return Colour.declare({ id, name: { fr: "Noir" }, hex: "#1A1A1A" });
}

export function colourWorld(journalFailure: Error | null = null) {
  const colours = new InMemoryColours();
  return {
    colours,
    holders: new InMemoryColourNameHolders(colours),
    journal: new RecordingJournal(journalFailure),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("fs"),
  };
}
