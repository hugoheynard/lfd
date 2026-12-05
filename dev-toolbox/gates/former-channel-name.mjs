#!/usr/bin/env node
/**
 * Gate : **le nom de l'ancien canal de vente en ligne ne revient pas.**
 *
 * Le canal est parti le 2026-09-21 (driver, paquet de transport, tables) ; son
 * vocabulaire a survécu trois semaines dans le contexte de vente, les contrats,
 * l'écran des points de vente, le journal, le semis et une cinquantaine de
 * commentaires. Le 2026-10-16, Hugo : « je ne veux plus un seul bout de code
 * [de ce canal], front, back, admin — c'est important ». Tout est sorti le même
 * jour, faits passés compris, renommés par migration (plan du retrait intégral
 * de l'ancien canal, `documentation/pim/`, S6).
 *
 * Sans porte, le mot revient au premier copier-coller d'un vieux document.
 *
 * ## Ce qu'elle lit
 *
 * Ce que git suit, et ce qui est en passe de l'être (`git grep --untracked`,
 * qui respecte `.gitignore`) — jamais le disque : le client Prisma généré et les
 * `dist/` n'appartiennent pas au dépôt. Insensible à la casse, texte seulement.
 *
 * ## Ce qu'elle admet
 *
 * - `apps/lfd-api/prisma/migrations/**` : les `migration.sql` déjà appliquées
 *   ne se touchent pas (checksum Prisma), et la migration qui a renommé les
 *   faits doit nommer ce qu'elle remplace. C'est la SEULE admission durable.
 *
 * ⚠️ Le mot n'est écrit nulle part ici en entier — ni dans le nom de la porte,
 * ni dans celui de son script : elle se refuserait elle-même. Il est recomposé
 * à l'exécution.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Le mot, recomposé pour que ce fichier ne le porte pas. */
const WORD = ["sho", "pify"].join("");

/** La seule admission durable. */
const ADMITTED = ["apps/lfd-api/prisma/migrations/**"];

const excludes = ADMITTED.map((glob) => `:(exclude,glob)${glob}`);
const result = spawnSync(
  "git",
  ["grep", "-n", "-i", "-I", "--untracked", "-e", WORD, "--", ".", ...excludes],
  { cwd: ROOT, encoding: "utf8" },
);

// `git grep` : 0 = trouvé, 1 = rien, au-delà = la commande elle-même a échoué.
if (result.status !== 0 && result.status !== 1) {
  console.error(
    `\n${FAIL} former-channel-name : git grep a échoué (code ${String(result.status)}).`,
  );
  console.error(result.stderr);
  process.exit(2);
}

// `chemin:ligne:texte` — on ne garde que l'endroit : le texte porterait le nom.
const offenders = result.stdout
  .split("\n")
  .map((line) => /^(.*?):(\d+):/u.exec(line))
  .filter((match) => match !== null)
  .map((match) => ({ file: match[1], line: Number(match[2]) }));

if (offenders.length > 0) {
  console.error(`\n${FAIL} former-channel-name\n`);
  for (const { file, line } of offenders) {
    flag({
      file,
      line,
      message:
        "porte le nom de l'ancien canal de vente en ligne — le retirer ; " +
        "seules les migrations appliquées le portent",
    });
  }
  console.error(
    "\n  Le nom de l'ancien canal de vente en ligne est sorti du dépôt le 2026-10-16,\n" +
      "  faits passés compris. Dire « l'ancien canal de vente en ligne » quand il faut\n" +
      "  en parler ; un réglage qui lui appartenait n'a plus de raison d'exister.\n",
  );
  process.exit(1);
}

console.log(
  `${OK} former-channel-name : aucun fichier suivi ne porte le nom de l'ancien canal\n` +
    `  (admis : ${ADMITTED.join(", ")}).`,
);
