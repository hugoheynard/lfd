import type { SeatingAllergyOptionsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AllergenCatalogueReader } from "../../../allergens/channels/choices/allergen-catalogue.reader.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { CONSENT_TEXT, CONSENT_VERSION } from "../domain/consent.js";
import { proposedMenu } from "./proposed-menu.js";

export class GetSeatingAllergyOptionsQuery {
  constructor(
    readonly subject: SeatingRef,
    readonly staffUserId: string,
  ) {}
}

/** Ce qu'on propose à un convive, et le texte d'accord à lui lire. */
@QueryHandler(GetSeatingAllergyOptionsQuery)
export class GetSeatingAllergyOptionsHandler implements IQueryHandler<
  GetSeatingAllergyOptionsQuery,
  SeatingAllergyOptionsView
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly allergens: AllergenCatalogueReader,
  ) {}

  async execute({
    subject,
    staffUserId,
  }: GetSeatingAllergyOptionsQuery): Promise<SeatingAllergyOptionsView> {
    await this.walls.subject(subject, staffUserId);
    const { categories } = proposedMenu(await this.allergens.catalogue());
    return { categories, consentText: CONSENT_TEXT, consentVersion: CONSENT_VERSION };
  }
}
