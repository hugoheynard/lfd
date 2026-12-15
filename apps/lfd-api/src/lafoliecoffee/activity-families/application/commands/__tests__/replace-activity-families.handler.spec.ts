import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import type { ActivityFamilyProps } from "../../../domain/entities/activity-family.js";
import { ActivityFamilyCatalog } from "../../../domain/entities/activity-family-catalog.js";
import { OverlappingNafPrefixesError } from "../../../domain/errors/activity-family-errors.js";
import { ActivityFamilyCatalogRepository } from "../../../domain/ports/activity-family-catalog.repository.js";
import { ReplaceActivityFamiliesCommand } from "../replace-activity-families.command.js";
import { ReplaceActivityFamiliesHandler } from "../replace-activity-families.handler.js";

class InMemoryCatalogs extends ActivityFamilyCatalogRepository {
  readonly saved: (readonly ActivityFamilyProps[])[] = [];

  constructor(private stored: readonly ActivityFamilyProps[]) {
    super();
  }

  load(): Promise<ActivityFamilyCatalog> {
    return Promise.resolve(ActivityFamilyCatalog.rehydrate(this.stored));
  }

  save(catalog: ActivityFamilyCatalog): Promise<void> {
    this.stored = catalog.families.map((family) => family.toProps());
    this.saved.push(this.stored);
    return Promise.resolve();
  }
}

const RESTAURANT = { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] };

function handlerOver(repository: InMemoryCatalogs): ReplaceActivityFamiliesHandler {
  return new ReplaceActivityFamiliesHandler(repository, new FixedIdGenerator("fam"));
}

describe("ReplaceActivityFamiliesHandler", () => {
  it("garde la clé donnée, en donne une neuve à une famille sans clé, et enregistre l'ordre", async () => {
    const repository = new InMemoryCatalogs([RESTAURANT]);
    await handlerOver(repository).execute(
      new ReplaceActivityFamiliesCommand([
        { label: "Boulangerie", prefixes: ["10.71"] },
        { id: "restaurant", label: "Restauration", prefixes: ["56.1"] },
      ]),
    );
    expect(repository.saved).toEqual([
      [
        { id: "fam_000001", label: "Boulangerie", prefixes: ["1071"] },
        { id: "restaurant", label: "Restauration", prefixes: ["561"] },
      ],
    ]);
  });

  it("rejouée, une famille neuve reprend la clé de la famille active de même nom", async () => {
    const repository = new InMemoryCatalogs([]);
    const handler = handlerOver(repository);
    const command = new ReplaceActivityFamiliesCommand([{ label: "Cafés", prefixes: ["5630"] }]);
    await handler.execute(command);
    await handler.execute(command);
    expect(repository.saved[1]).toEqual(repository.saved[0]);
  });

  it("n'enregistre rien quand l'agrégat refuse", async () => {
    const repository = new InMemoryCatalogs([RESTAURANT]);
    await expect(
      handlerOver(repository).execute(
        new ReplaceActivityFamiliesCommand([
          { label: "Restauration", prefixes: ["56"] },
          { label: "Cafés", prefixes: ["56.30"] },
        ]),
      ),
    ).rejects.toThrow(OverlappingNafPrefixesError);
    expect(repository.saved).toEqual([]);
  });
});
