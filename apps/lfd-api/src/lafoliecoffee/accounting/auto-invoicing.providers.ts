import type { Provider } from "@nestjs/common";

import { SetAutoInvoicingHandler } from "./application/commands/set-auto-invoicing.handler.js";
import { ListAutoInvoicingHandler } from "./application/queries/list-auto-invoicing.handler.js";
import { AutoInvoicingEntitiesReader } from "./domain/ports/auto-invoicing-entities.reader.js";
import { AutoInvoicingStateReader } from "./domain/ports/auto-invoicing-state.reader.js";
import { EntityInvoicingSettingsRepository } from "./domain/ports/entity-invoicing-settings.repository.js";
import { PrismaAutoInvoicingEntitiesReader } from "./infrastructure/prisma-auto-invoicing-entities.reader.js";
import { PrismaAutoInvoicingStateReader } from "./infrastructure/prisma-auto-invoicing-state.reader.js";
import { PrismaEntityInvoicingSettingsRepository } from "./infrastructure/prisma-entity-invoicing-settings.repository.js";

/**
 * L'émission automatique des factures, un réglage par entité
 * (`entity_invoicing_settings`) : la bascule, sa lecture d'écran, et les deux
 * lecteurs qui la consultent — le passage de 23h55 et la retenue de l'e-mail.
 */
export const AUTO_INVOICING_PROVIDERS: readonly Provider[] = [
  { provide: EntityInvoicingSettingsRepository, useClass: PrismaEntityInvoicingSettingsRepository },
  { provide: AutoInvoicingEntitiesReader, useClass: PrismaAutoInvoicingEntitiesReader },
  { provide: AutoInvoicingStateReader, useClass: PrismaAutoInvoicingStateReader },
  SetAutoInvoicingHandler,
  ListAutoInvoicingHandler,
];
