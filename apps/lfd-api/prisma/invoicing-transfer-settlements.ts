import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaTransferSettlementDryRun } from "../src/lafoliecoffee/accounting/infrastructure/prisma-transfer-settlement-dry-run.js";
import { PrismaClient } from "../src/platform/database/client/client.js";
import {
  assertTransferSettlementsTarget,
  parseTransferSettlementsArgs,
  transferSettlementsReport,
} from "./invoicing-transfer-settlements-options.js";

/**
 * **`pnpm tool invoicing:transfer-settlements --dry-run`** — ce que la
 * migration `20261204180000_le_registre_des_reglements_par_virement`
 * recopierait au registre du bloc `invoicing`, et les factures que sa
 * vérification refuserait. LECTURE seule. Sortie 0 : zéro refus ; 1 : au
 * moins une facture refusée (le déploiement ne part pas) ; 2 : panne ou
 * cible refusée.
 *
 * Cible locale seulement, sauf `--production <nom de la base>` retapé, sur
 * ordre de Hugo. Il ne démarre PAS l'`AppModule` : un client Prisma nu.
 */
async function main(): Promise<number> {
  const options = parseTransferSettlementsArgs(process.argv.slice(2));
  const url = process.env["DATABASE_LFD_URL"] ?? "";
  assertTransferSettlementsTarget(url, options);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const dryRun = new PrismaTransferSettlementDryRun(prisma);
    const copies = await dryRun.copies();
    const torn = await dryRun.tornInvoices();
    for (const line of transferSettlementsReport(copies, torn)) {
      console.log(line);
    }
    return torn.length === 0 ? 0 : 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (cause: unknown) => {
    console.error("essai à sec des règlements par virement : échec", cause);
    process.exitCode = 2;
  },
);
