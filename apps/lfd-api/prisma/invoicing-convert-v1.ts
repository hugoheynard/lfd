import "dotenv/config";

import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { PrismaEntityLogo } from "../src/legal-entities/entity/infrastructure/prisma-entity-logo.js";
import { InvoiceFontSource } from "../src/lafoliecoffee/accounting/domain/ports/invoice-font-source.js";
import { DiskInvoiceFontSource } from "../src/lafoliecoffee/accounting/infrastructure/disk-invoice-font-source.js";
import { ConvertV1Invoices } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/convert-v1.js";
import { conversionReport } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/v1-conversion-report.js";
import { AppConfigModule } from "../src/platform/config/config.module.js";
import { ContextModule } from "../src/platform/context/context.module.js";
import { DatabaseModule } from "../src/platform/database/database.module.js";
import { assertConversionTarget, parseConversionArgs } from "./invoicing-convert-v1-options.js";

/**
 * Le contexte de l'outil : la base, le stockage, les polices et le logo —
 * rien d'autre. Ni l'`AppModule`, ni ses tâches de fond : elles tourneraient
 * contre la base visée, production comprise. Aucun serveur HTTP.
 */
@Module({
  imports: [AppConfigModule, ContextModule, DatabaseModule],
  providers: [
    ConvertV1Invoices,
    { provide: InvoiceFontSource, useClass: DiskInvoiceFontSource },
    { provide: EntityLogo, useClass: PrismaEntityLogo },
  ],
})
class ConvertV1ToolModule {}

/**
 * **`pnpm tool invoicing:convert-v1 --dry-run`** — relit chaque facture au
 * corps v1, la traduit en v2, la rend en mémoire et la compare à son
 * document archivé (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`,
 * § 5.3). Sortie 0 : zéro différence ; 1 : au moins une pièce non prouvée ;
 * 2 : refus (`--apply` pas encore admis, cible non confirmée).
 *
 * Cible locale seulement, sauf `--production <nom de la base>` retapé — et
 * en production, seulement sur ordre de Hugo.
 */
async function main(): Promise<number> {
  const options = parseConversionArgs(process.argv.slice(2));
  assertConversionTarget(process.env["DATABASE_LFD_URL"] ?? "", options);
  const app = await NestFactory.createApplicationContext(ConvertV1ToolModule, {
    logger: ["error", "warn"],
  });
  try {
    const tool = app.get(ConvertV1Invoices);
    if (options.mode === "apply") {
      console.error(await tool.applyRefusal());
      return 2;
    }
    const outcomes = await tool.dryRun();
    console.log(conversionReport(outcomes, true));
    return outcomes.some((outcome) => outcome.level === "non_prouvee") ? 1 : 0;
  } finally {
    await app.close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (cause: unknown) => {
    console.error(cause);
    process.exitCode = 2;
  },
);
