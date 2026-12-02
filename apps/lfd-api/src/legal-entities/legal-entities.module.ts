import { Global, Module } from "@nestjs/common";

import { CreditorFreeze } from "./channels/gestures/creditor-freeze.js";
import { PrismaCreditorFreeze } from "./creditor/infrastructure/prisma-creditor-freeze.js";

/**
 * **Le bloc `legal-entities`** — la société qui vend et encaisse
 * (`documentation/comptabilite/facturation/plan-legal-entities.md`, § 2.1).
 *
 * **Global**, comme le bloc `mail` : un bloc métier n'a le droit d'importer
 * que le canal (`legal-entities/channels/`), jamais ce module ; la racine de
 * composition l'importe une fois, et les ports du canal se résolvent partout.
 */
@Global()
@Module({
  providers: [{ provide: CreditorFreeze, useClass: PrismaCreditorFreeze }],
  exports: [CreditorFreeze],
})
export class LegalEntitiesModule {}
