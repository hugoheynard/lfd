import type { Provider, Type } from "@nestjs/common";

import { AssignLedgerAccountsHandler } from "./application/commands/assign-ledger-accounts.handler.js";
import { ListLedgerAccountsHandler } from "./application/queries/list-ledger-accounts.handler.js";
import {
  LedgerAccountsReader,
  LedgerCodeRegisterRepository,
} from "./domain/ports/ledger-code-register.repository.js";
import { PayerReferencesReader } from "./domain/ports/payer-references.reader.js";
import { AdminLedgerAccountsController } from "./http/admin-ledger-accounts.controller.js";
import {
  PrismaLedgerAccountsReader,
  PrismaLedgerCodeRegisterRepository,
} from "./infrastructure/prisma-ledger-code-register.repository.js";
import { PrismaPayerReferencesReader } from "./infrastructure/prisma-payer-references.reader.js";

/** Les codes comptables des clients, à part du module, qui dépasse déjà la taille d'un fichier. */
export const LEDGER_ACCOUNT_PROVIDERS: readonly Provider[] = [
  { provide: LedgerAccountsReader, useClass: PrismaLedgerAccountsReader },
  { provide: LedgerCodeRegisterRepository, useClass: PrismaLedgerCodeRegisterRepository },
  { provide: PayerReferencesReader, useClass: PrismaPayerReferencesReader },
  ListLedgerAccountsHandler,
  AssignLedgerAccountsHandler,
];

export const LEDGER_ACCOUNT_CONTROLLERS: readonly Type[] = [AdminLedgerAccountsController];
