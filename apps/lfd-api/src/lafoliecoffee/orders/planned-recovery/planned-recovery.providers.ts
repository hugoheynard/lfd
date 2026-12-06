import type { Provider } from "@nestjs/common";

import { DraftUnroutedPlannedColumnHandler } from "./application/commands/draft-unrouted-planned-column.handler.js";
import { ListUnroutedPlannedColumnsHandler } from "./application/queries/list-unrouted-planned-columns.handler.js";
import { CompanyDisplayNamesReader } from "./domain/ports/company-display-names.reader.js";
import { OrderDraftOpening } from "./domain/ports/order-draft-opening.js";
import { AdminPlannerUnroutedController } from "./http/admin-planner-unrouted.controller.js";
import { PrismaCompanyDisplayNamesReader } from "./infrastructure/prisma-company-display-names.reader.js";
import { PrismaOrderDraftOpening } from "./infrastructure/prisma-order-draft-opening.js";

/**
 * Les providers de la **reprise d'une commande planifiée manquée sans mode ni
 * heure** (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`) :
 * la liste, et l'ouverture du brouillon de saisie. La colonne se solde dans
 * la passation de l'équipe (`StaffOrderPlacement`), par le canal du
 * planificateur.
 */
export const ORDER_PLANNED_RECOVERY_PROVIDERS: readonly Provider[] = [
  { provide: OrderDraftOpening, useClass: PrismaOrderDraftOpening },
  { provide: CompanyDisplayNamesReader, useClass: PrismaCompanyDisplayNamesReader },
  ListUnroutedPlannedColumnsHandler,
  DraftUnroutedPlannedColumnHandler,
];

/** Les routes de la reprise, vues de l'équipe. */
export const ORDER_PLANNED_RECOVERY_CONTROLLERS = [AdminPlannerUnroutedController] as const;
