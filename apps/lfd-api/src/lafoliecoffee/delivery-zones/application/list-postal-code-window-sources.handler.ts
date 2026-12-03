import type { PostalCodeWindowSourceView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveryZoneOfPostalCodeReader } from "../../orders/domain/ports/delivery-zone-of-postal-code.reader.js";
import { ZoneWindowsReader } from "../../orders/domain/ports/zone-windows.reader.js";
import { ListPostalCodeWindowSourcesQuery } from "./list-postal-code-window-sources.query.js";

/**
 * La source des fenêtres pour chaque code postal, par les deux lectures mêmes
 * que la passation : la zone du code postal (`DeliveryZoneOfPostalCodeReader`,
 * la règle des frais) puis ce qu'elle impose (`ZoneWindowsReader`). Aucune
 * seconde règle : la fiche grise exactement ce que la passation remplace.
 *
 * La source ne dépend pas du jour : la grille se lit sans jour (`null`). Un
 * code postal demandé deux fois n'est lu qu'une fois, une zone aussi.
 */
@QueryHandler(ListPostalCodeWindowSourcesQuery)
export class ListPostalCodeWindowSourcesHandler implements IQueryHandler<
  ListPostalCodeWindowSourcesQuery,
  readonly PostalCodeWindowSourceView[]
> {
  constructor(
    private readonly zoneOf: DeliveryZoneOfPostalCodeReader,
    private readonly windows: ZoneWindowsReader,
  ) {}

  async execute(
    query: ListPostalCodeWindowSourcesQuery,
  ): Promise<readonly PostalCodeWindowSourceView[]> {
    const codes = [...new Set(query.postalCodes)];
    const zoneIds = await Promise.all(codes.map((code) => this.zoneOf.zoneIdOf(code)));
    const zones = [...new Set(zoneIds.filter((id): id is string => id !== null))];
    const generated = new Set<string>();
    await Promise.all(
      zones.map(async (zoneId) => {
        if ((await this.windows.forZone(zoneId, null)).source === "generated") {
          generated.add(zoneId);
        }
      }),
    );
    return codes.map((postalCode, index) => {
      const zoneId = zoneIds[index] ?? null;
      return {
        postalCode,
        zoneId,
        source: zoneId !== null && generated.has(zoneId) ? "generated" : "commercial",
      };
    });
  }
}
