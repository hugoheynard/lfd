import {
  DOSSIER_LINE_ORDERS,
  DOSSIER_PUBLIC_PICKUP_LAYOUTS,
  DOSSIER_SHEET_ORDERS,
  HIDEABLE_DOSSIER_PARTS,
  type DossierLineOrder,
  type DossierPublicPickupLayout,
  type DossierSheetOrder,
  type HideableDossierPart,
  PRODUCTION_GROUPINGS,
  type ProductionGrouping,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import { ProductionDisplaySettings } from "../domain/entities/production-display-settings.js";
import { ProductionDisplaySettingsReader } from "../domain/ports/production-display-settings.reader.js";
import { PRODUCTION_DISPLAY_SETTINGS_KEY } from "./production-display-settings.key.js";

/** Un rangement que le CHECK de la base aurait dû refuser. */
class UnknownProductionGroupingError extends TechnicalError {
  constructor(raw: string) {
    super(
      "production.display_settings.unknown_grouping",
      `Le réglage du rangement du fournil vaut « ${raw} », que le serveur ne connaît pas : vérifiez la contrainte de la table production_display_settings.`,
    );
  }
}

function groupingFrom(raw: string): ProductionGrouping {
  const known = PRODUCTION_GROUPINGS.find((grouping) => grouping === raw);
  if (known === undefined) {
    throw new UnknownProductionGroupingError(raw);
  }
  return known;
}

/** Un ordre du dossier que le CHECK de la base aurait dû refuser. */
class UnknownDossierLineOrderError extends TechnicalError {
  constructor(raw: string) {
    super(
      "production.display_settings.unknown_dossier_line_order",
      `L'ordre des produits du dossier vaut « ${raw} », que le serveur ne connaît pas : vérifiez la contrainte de la table production_display_settings.`,
    );
  }
}

function dossierLineOrderFrom(raw: string): DossierLineOrder {
  const known = DOSSIER_LINE_ORDERS.find((order) => order === raw);
  if (known === undefined) {
    throw new UnknownDossierLineOrderError(raw);
  }
  return known;
}

/** Un ordre des fiches que le CHECK de la base aurait dû refuser. */
class UnknownDossierSheetOrderError extends TechnicalError {
  constructor(raw: string) {
    super(
      "production.display_settings.unknown_dossier_sheet_order",
      `L'ordre des fiches du dossier vaut « ${raw} », que le serveur ne connaît pas : vérifiez la contrainte de la table production_display_settings.`,
    );
  }
}

function dossierSheetOrderFrom(raw: string): DossierSheetOrder {
  const known = DOSSIER_SHEET_ORDERS.find((order) => order === raw);
  if (known === undefined) {
    throw new UnknownDossierSheetOrderError(raw);
  }
  return known;
}

/** Une partie que le CHECK de la base aurait dû refuser. */
class UnknownDossierPartError extends TechnicalError {
  constructor(raw: string) {
    super(
      "production.display_settings.unknown_dossier_part",
      `La partie du dossier « ${raw} » est inconnue du serveur : vérifiez la contrainte de la table production_display_settings.`,
    );
  }
}

function hiddenPartFrom(raw: string): HideableDossierPart {
  const known = HIDEABLE_DOSSIER_PARTS.find((part) => part === raw);
  if (known === undefined) {
    throw new UnknownDossierPartError(raw);
  }
  return known;
}

/** Un format des retraits particuliers que le CHECK de la base aurait dû refuser. */
class UnknownPublicPickupLayoutError extends TechnicalError {
  constructor(raw: string) {
    super(
      "production.display_settings.unknown_public_pickup_layout",
      `Le format des retraits particuliers vaut « ${raw} », que le serveur ne connaît pas : vérifiez la contrainte de la table production_display_settings.`,
    );
  }
}

function publicPickupLayoutFrom(raw: string): DossierPublicPickupLayout {
  const known = DOSSIER_PUBLIC_PICKUP_LAYOUTS.find((layout) => layout === raw);
  if (known === undefined) {
    throw new UnknownPublicPickupLayoutError(raw);
  }
  return known;
}

/** Adaptateur Prisma de la lecture du rangement du fournil. */
@Injectable()
export class PrismaProductionDisplaySettingsReader extends ProductionDisplaySettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async current(): Promise<ProductionDisplaySettings | null> {
    const row = await this.prisma.productionDisplaySettings.findUnique({
      where: { key: PRODUCTION_DISPLAY_SETTINGS_KEY },
      select: {
        showSubcategories: true,
        grouping: true,
        dossierLineOrder: true,
        dossierCalendar: true,
        dossierSheetOrder: true,
        dossierHiddenParts: true,
        dossierPublicPickupLayout: true,
        dossierDeliveryProcedure: true,
      },
    });
    return row === null
      ? null
      : ProductionDisplaySettings.of({
          showSubcategories: row.showSubcategories,
          grouping: groupingFrom(row.grouping),
          dossierLineOrder: dossierLineOrderFrom(row.dossierLineOrder),
          dossierCalendar: row.dossierCalendar,
          dossierSheetOrder: dossierSheetOrderFrom(row.dossierSheetOrder),
          dossierHiddenParts: row.dossierHiddenParts.map(hiddenPartFrom),
          dossierPublicPickupLayout: publicPickupLayoutFrom(row.dossierPublicPickupLayout),
          dossierDeliveryProcedure: row.dossierDeliveryProcedure,
        });
  }
}
