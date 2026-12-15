import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { ActivityFamilyProps } from "../../domain/entities/activity-family.js";
import type { ActivityFamilyCatalog } from "../../domain/entities/activity-family-catalog.js";
import { ActivityFamilyCatalogRepository } from "../../domain/ports/activity-family-catalog.repository.js";
import {
  type ActivityFamilyDraft,
  ReplaceActivityFamiliesCommand,
} from "./replace-activity-families.command.js";

/**
 * Charge le catalogue, le remplace (l'agrégat refuse un recouvrement, un nom
 * dupliqué…), l'enregistre.
 *
 * Une famille sans `id` dont le nom est déjà celui d'une famille active
 * reprend sa clé : rejoué, le même `PUT` pose le même état au lieu d'archiver
 * la famille de la veille pour en créer une jumelle. Sinon, elle prend un ULID.
 */
@CommandHandler(ReplaceActivityFamiliesCommand)
export class ReplaceActivityFamiliesHandler implements ICommandHandler<
  ReplaceActivityFamiliesCommand,
  void
> {
  constructor(
    private readonly repository: ActivityFamilyCatalogRepository,
    private readonly ids: IdGenerator,
  ) {}

  async execute(command: ReplaceActivityFamiliesCommand): Promise<void> {
    const catalog = await this.repository.load();
    catalog.replace(command.families.map((draft) => this.identified(draft, catalog)));
    await this.repository.save(catalog);
  }

  private identified(
    draft: ActivityFamilyDraft,
    catalog: ActivityFamilyCatalog,
  ): ActivityFamilyProps {
    const id = draft.id ?? sameLabelId(draft.label, catalog) ?? this.ids.next();
    return { id, label: draft.label, prefixes: draft.prefixes };
  }
}

function sameLabelId(label: string, catalog: ActivityFamilyCatalog): string | null {
  const folded = label.trim().toLocaleLowerCase("fr");
  return (
    catalog.families.find((family) => family.label.toLocaleLowerCase("fr") === folded)?.id ?? null
  );
}
