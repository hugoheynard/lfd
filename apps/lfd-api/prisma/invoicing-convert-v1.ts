import "dotenv/config";

import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { PrismaEntityLogo } from "../src/legal-entities/entity/infrastructure/prisma-entity-logo.js";
import { InvoiceFontSource } from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { DiskInvoiceFontSource } from "../src/invoicing/documents/infrastructure/disk-invoice-font-source.js";
import { ConvertV1Invoices } from "../src/invoicing/invoice/legacy-v1/conversion/convert-v1.js";
import { conversionReport } from "../src/invoicing/invoice/legacy-v1/conversion/v1-conversion-report.js";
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
 * corps v1, la traduit en v2, la rend en mémoire et la compare à son document
 * archivé (`documentation/comptabilite/facturation/le-bloc-invoicing.md`,
 * § 5.3). N'écrit RIEN. Sortie 0 : zéro différence ; 1 : au moins une pièce
 * non prouvée ; 2 : refus (cible non confirmée, `--apply`, panne).
 *
 * La conversion n'a qu'un chemin d'écriture : la page Conversion des factures
 * du back-office (`plan-conversion-au-back-office.md`, § 2.1). Cible locale
 * seulement, sauf `--production <nom de la base>` retapé.
 */
async function main(): Promise<number> {
  const options = parseConversionArgs(process.argv.slice(2));
  assertConversionTarget(process.env["DATABASE_LFD_URL"] ?? "", options);
  const app = await NestFactory.createApplicationContext(ConvertV1ToolModule, {
    logger: ["error", "warn"],
  });
  try {
    const outcomes = await app.get(ConvertV1Invoices).dryRun();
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
