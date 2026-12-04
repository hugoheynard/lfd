import { refuseNonLocalTarget } from "./local-target.js";

/**
 * Le seul mode de l'outil : `--dry-run`. La conversion elle-même se lance
 * depuis le back-office, page Conversion des factures — un seul chemin
 * d'écriture (`plan-conversion-au-back-office.md`, § 2.1).
 */
export interface ConversionOptions {
  readonly mode: "dry-run";
  /** Le nom de la base distante, retapé ; `null` : cible locale seulement. */
  readonly production: string | null;
}

/** `--dry-run` obligatoire ; `--apply` est refusé ; `--production <base>` en option. */
export function parseConversionArgs(args: readonly string[]): ConversionOptions {
  if (args.includes("--apply")) {
    throw new Error(
      "--apply n'existe plus : la conversion se lance depuis le back-office, Comptabilité › Conversion des factures.",
    );
  }
  if (!args.includes("--dry-run")) {
    throw new Error("Préciser --dry-run (relecture, rien n'est écrit).");
  }
  const at = args.indexOf("--production");
  const production = at < 0 ? null : (args[at + 1] ?? "");
  if (production === "") {
    throw new Error("--production attend le nom exact de la base visée.");
  }
  return { mode: "dry-run", production };
}

/** Une base distante n'est visée que si son nom est retapé à l'identique. */
export function assertConversionTarget(url: string, options: ConversionOptions): void {
  if (options.production === null) {
    refuseNonLocalTarget(
      url,
      "la conversion relit les factures émises ; une base distante exige --production <nom de la base>.",
    );
    return;
  }
  if (url === "") {
    throw new Error("DATABASE_LFD_URL manquant : aucune cible.");
  }
  const database = decodeURIComponent(new URL(url).pathname.replace(/^\//u, ""));
  if (database !== options.production) {
    throw new Error(
      `Nom de base retapé « ${options.production} », cible « ${database} » : rien n'est lancé.`,
    );
  }
}
