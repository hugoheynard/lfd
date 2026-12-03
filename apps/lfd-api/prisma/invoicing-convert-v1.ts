import "dotenv/config";

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { PrismaEntityLogo } from "../src/legal-entities/entity/infrastructure/prisma-entity-logo.js";
import { InvoiceFontSource } from "../src/lafoliecoffee/accounting/domain/ports/invoice-font-source.js";
import { DiskInvoiceFontSource } from "../src/lafoliecoffee/accounting/infrastructure/disk-invoice-font-source.js";
import { ConvertV1Invoices } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/convert-v1.js";
import { V1ConversionWriter } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/v1-conversion-writer.js";
import {
  applyReport,
  conversionReport,
} from "../src/lafoliecoffee/accounting/legacy-v1/conversion/v1-conversion-report.js";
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
    V1ConversionWriter,
    { provide: InvoiceFontSource, useClass: DiskInvoiceFontSource },
    { provide: EntityLogo, useClass: PrismaEntityLogo },
  ],
})
class ConvertV1ToolModule {}

/**
 * **`pnpm tool invoicing:convert-v1 --dry-run | --apply`** — relit chaque
 * facture au corps v1, la traduit en v2, la rend en mémoire et la compare à
 * son document archivé (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`,
 * § 5.3). `--apply` convertit ensuite chaque pièce, ou aucune si une seule
 * n'est pas prouvée ; `--logo-out <dossier>` y ressort alors le logo archivé
 * des pièces « logo changé ». Sortie 0 : zéro différence ; 1 : au moins une
 * pièce non prouvée ; 2 : refus (cible non confirmée, panne).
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
    if (options.mode === "dry-run") {
      const outcomes = await tool.dryRun();
      console.log(conversionReport(outcomes, true));
      return outcomes.some((outcome) => outcome.level === "non_prouvee") ? 1 : 0;
    }
    const run = await tool.apply();
    const written = await writeLogos(run.logos, options.logoOut);
    console.log(applyReport(run, written));
    return run.outcomes.some((outcome) => outcome.level === "non_prouvee") ? 1 : 0;
  } finally {
    await app.close();
  }
}

/** Écrit chaque logo ressorti dans le dossier demandé ; rend les chemins écrits. */
async function writeLogos(
  logos: Awaited<ReturnType<ConvertV1Invoices["apply"]>>["logos"],
  directory: string | null,
): Promise<readonly string[]> {
  if (directory === null) {
    return [];
  }
  await mkdir(directory, { recursive: true });
  const written: string[] = [];
  for (const { number, logo } of logos) {
    if (logo.kind === "file") {
      const path = join(directory, `${number}-logo.${logo.extension}`);
      await writeFile(path, logo.bytes);
      written.push(path);
    }
  }
  return written;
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
