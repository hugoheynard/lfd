import type {
  TornTransferInvoice,
  TransferSettlementCopy,
} from "../src/lafoliecoffee/accounting/infrastructure/prisma-transfer-settlement-dry-run.js";
import { refuseNonLocalTarget } from "./local-target.js";

/**
 * **Les options de l'essai à sec des règlements par virement, et son
 * rapport.** Pur : le script les lit, les tests les éprouvent sans base.
 * L'outil n'a qu'un mode, `--dry-run` : la recopie elle-même est la
 * migration.
 */
export interface TransferSettlementsOptions {
  readonly mode: "dry-run";
  /** Le nom de base retapé après `--production`, ou `null` (cible locale seulement). */
  readonly production: string | null;
}

const USAGE =
  "Usage : invoicing:transfer-settlements --dry-run [--production <nom de la base>]. " +
  "Rien n'est écrit : la recopie est la migration.";

/** @throws {Error} `--dry-run` absent, une option inconnue, ou `--production` sans nom. */
export function parseTransferSettlementsArgs(argv: readonly string[]): TransferSettlementsOptions {
  let dryRun = false;
  let production: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      continue;
    }
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--production") {
      const name = argv[i + 1];
      if (name === undefined || name.startsWith("--") || name === "") {
        throw new Error(`--production exige le nom de la base, retapé. ${USAGE}`);
      }
      production = name;
      i += 1;
    } else {
      throw new Error(`Option inconnue « ${String(arg)} ». ${USAGE}`);
    }
  }
  if (!dryRun) {
    throw new Error(`Préciser --dry-run. ${USAGE}`);
  }
  return { mode: "dry-run", production };
}

/**
 * Sans `--production`, la cible doit être locale. Avec, le nom retapé doit
 * être celui de la base de l'URL.
 *
 * @throws {Error} cible refusée.
 */
export function assertTransferSettlementsTarget(
  url: string,
  options: TransferSettlementsOptions,
): void {
  if (options.production === null) {
    refuseNonLocalTarget(
      url,
      "l'essai relit les règlements par virement ; une base distante exige --production <nom de la base>.",
    );
    return;
  }
  if (url === "") {
    throw new Error("DATABASE_LFD_URL manquant : aucune cible.");
  }
  const database = decodeURIComponent(new URL(url).pathname.replace(/^\//u, ""));
  if (database !== options.production) {
    throw new Error(
      `Nom de base retapé « ${options.production} », cible « ${database} » : rien n'est lancé. ` +
        "Retapez le nom exact de la base visée par DATABASE_LFD_URL.",
    );
  }
}

/**
 * Le rapport, en lignes : les comptes d'abord, puis chaque facture que la
 * vérification refuserait — le déploiement ne part que sur zéro refus —,
 * puis chaque ligne que la recopie écrirait.
 */
export function transferSettlementsReport(
  copies: readonly TransferSettlementCopy[],
  torn: readonly TornTransferInvoice[],
): readonly string[] {
  const out = [
    "Registre des règlements par virement — ESSAI À SEC (rien n'est écrit)",
    `  ${copies.length} ligne(s) que la recopie écrirait · ${torn.length} facture(s) que la vérification refuserait`,
  ];
  for (const invoice of torn) {
    out.push(
      `  REFUS ${invoice.invoiceId} — ${invoice.settledOrders}/${invoice.orders} bon(s) réglé(s), ` +
        `virement(s) cité(s) : ${invoice.transferIds.join(", ") || "aucun"}`,
    );
  }
  for (const copy of copies) {
    out.push(
      `  ${copy.invoiceId} — virement ${copy.bankTransferRef}, réglée le ${copy.settledAt.toISOString()}`,
    );
  }
  return out;
}
