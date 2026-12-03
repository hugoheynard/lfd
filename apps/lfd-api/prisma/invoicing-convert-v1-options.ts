import { refuseNonLocalTarget } from "./local-target.js";

/** Les deux modes de l'outil (`plan-bloc-invoicing.md`, § 5.3). */
export interface ConversionOptions {
  readonly mode: "dry-run" | "apply";
  /** Le nom de la base distante, retapé ; `null` : cible locale seulement. */
  readonly production: string | null;
  /** Où ressortir le logo archivé d'une pièce « logo changé » ; `null` : nulle part. */
  readonly logoOut: string | null;
}

/** `--dry-run` ou `--apply`, l'un des deux exactement ; `--production <base>` et `--logo-out <dossier>` en option. */
export function parseConversionArgs(args: readonly string[]): ConversionOptions {
  const dryRun = args.includes("--dry-run");
  const apply = args.includes("--apply");
  if (dryRun === apply) {
    throw new Error("Préciser --dry-run (relecture, rien n'est écrit) ou --apply, et un seul.");
  }
  const at = args.indexOf("--production");
  const production = at < 0 ? null : (args[at + 1] ?? "");
  if (production === "") {
    throw new Error("--production attend le nom exact de la base visée.");
  }
  const out = args.indexOf("--logo-out");
  const logoOut = out < 0 ? null : (args[out + 1] ?? "");
  if (logoOut === "") {
    throw new Error("--logo-out attend le dossier où ressortir les logos archivés.");
  }
  return { mode: dryRun ? "dry-run" : "apply", production, logoOut };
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
