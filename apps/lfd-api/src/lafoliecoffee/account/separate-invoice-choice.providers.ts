import type { Provider, Type } from "@nestjs/common";

import { SetSeparateInvoiceChoiceHandler } from "./application/commands/set-separate-invoice-choice.handler.js";
import { GetSeparateInvoiceChoiceHandler } from "./application/queries/get-separate-invoice-choice.handler.js";
import { SeparateInvoiceChoiceReader } from "./domain/ports/separate-invoice-choice.reader.js";
import { SeparateInvoiceChoiceRepository } from "./domain/ports/separate-invoice-choice.repository.js";
import { AdminCompanySeparateInvoiceChoiceController } from "./http/admin-company-separate-invoice-choice.controller.js";
import { PrismaSeparateInvoiceChoiceReader } from "./infrastructure/prisma-separate-invoice-choice.reader.js";
import { PrismaSeparateInvoiceChoiceRepository } from "./infrastructure/prisma-separate-invoice-choice.repository.js";

/**
 * « Ce client peut demander une facture à part » : le geste et la lecture de la
 * carte de la fiche client. À part du module, qui dépasse déjà la taille d'un
 * fichier. La passation lit le réglage par `SeparateInvoiceChoicePolicy`, relié
 * dans `appBootstrap/wiring/lafoliecoffee/separate-invoice-choice-policy.module.ts`.
 */
export const SEPARATE_INVOICE_CHOICE_PROVIDERS: readonly Provider[] = [
  SetSeparateInvoiceChoiceHandler,
  GetSeparateInvoiceChoiceHandler,
  { provide: SeparateInvoiceChoiceRepository, useClass: PrismaSeparateInvoiceChoiceRepository },
  { provide: SeparateInvoiceChoiceReader, useClass: PrismaSeparateInvoiceChoiceReader },
];

export const SEPARATE_INVOICE_CHOICE_CONTROLLERS: readonly Type[] = [
  AdminCompanySeparateInvoiceChoiceController,
];
