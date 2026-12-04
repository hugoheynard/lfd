// pnpm tool invoicing:compare <ref> [--keep]
//
// **Rien ne change pour un client quand la facture sort de l'application** —
// la preuve du plan `documentation/comptabilite/facturation/plan-bloc-invoicing.md`,
// § 9.1. La spec `apps/lfd-api/test/invoicing-compare.e2e-spec.ts` émet un jeu
// de factures par le vrai chemin et écrit leurs PDF ; cet outil la lance sur
// `<ref>` (le commit de B2 ou un commit postérieur : la spec n'existe pas
// avant) et sur la copie de travail courante, le même jour, puis compare
// chaque PDF à l'octet.
//
// Les étapes, dans l'ordre :
//   1. refuse de démarrer si une chaîne e2e tourne déjà (les bases et les
//      buckets du worker 1 sont partagés) ;
//   2. une copie de travail détachée de `<ref>` dans un dossier temporaire,
//      ses dépendances installées et ses paquets construits ;
//   3. de chaque côté : la base de comparaison SUPPRIMÉE puis recréée
//      (`db:test:setup` ne remet pas à zéro une base existante, et les
//      numéros de commande viennent de séquences que la troncature garde),
//      puis la spec, seule, sur un seul worker ;
//   4. chaque PDF comparé à l'octet ; une différence est dépliée (flux
//      décompressés, squelette, XML Factur-X) et montrée en diff.
//
// Sortie 0 : tout identique. 1 : au moins une différence. 2 : l'outil n'a pas
// pu comparer (référence sans la spec, spec rouge, base injoignable).
// La copie de `<ref>` est retirée à la fin, sauf avec `--keep` ; les PDF et
// leurs vues dépliées restent dans le dossier temporaire, dont le chemin est
// affiché.

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { differingViews, pdfViews } from "./pdf-anatomy.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const SPEC = "test/invoicing-compare.e2e-spec.ts";
const API = "apps/lfd-api";
/** Une base à part, au nom jetable que le harnais exige (`_test`) ; le worker 1 la suffixe. */
const DATABASE_URL = "postgresql://lfc:lfc@localhost:5433/lfc_invcmp_test";
const WORKER_DATABASE = "lfc_invcmp_test_w1";
const ADMIN_URL = "postgresql://lfc:lfc@localhost:5433/postgres";
/** Combien de lignes d'un diff on montre par vue : au-delà, le fichier est là. */
const DIFF_LINES = 80;

class Refusal extends Error {}

function run(command, args, options = {}) {
  console.log(`  $ ${command} ${args.join(" ")}${options.cwd ? `   (dans ${options.cwd})` : ""}`);
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    throw new Refusal(`« ${command} ${args.join(" ")} » a échoué (code ${String(result.status)}).`);
  }
}

function git(args, cwd = ROOT) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

/** Une chaîne e2e à la fois : deux suites sur la même base se tronquent l'une l'autre. */
function refuseIfJestRuns() {
  const found = spawnSync("pgrep", ["-f", "jest"], { encoding: "utf8" });
  if (found.status === 0) {
    throw new Refusal(
      `une chaîne jest tourne déjà (pid ${found.stdout.trim().split("\n").join(", ")}). ` +
        "Attendez sa fin : elle partage les bases et les buckets du worker 1.",
    );
  }
}

/** La copie de `<ref>`, installée et construite comme la CI le ferait. */
function prepareReference(sha, workdir) {
  const tree = join(workdir, "ref");
  run("git", ["worktree", "add", "--detach", tree, sha], { cwd: ROOT });
  if (!existsSync(join(tree, API, SPEC))) {
    throw new Refusal(
      `${sha.slice(0, 9)} ne porte pas ${API}/${SPEC} : la référence est le commit de B2 ou un commit postérieur.`,
    );
  }
  run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
    cwd: tree,
    env: { ...process.env, LFD_SKIP_GRAPHIFY: "1" },
  });
  return tree;
}

/** Les paquets dont l'API dépend, construits : les e2e lisent leurs `dist/`. */
function buildPackages(tree) {
  run("pnpm", ["exec", "turbo", "run", "build", "--filter=lfd-api^..."], { cwd: tree });
}

/** Supprime la base de comparaison : la prochaine `db:test:setup` la recrée vierge. */
async function dropDatabase() {
  const require = createRequire(join(ROOT, API, "package.json"));
  const { Client } = require("pg");
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${WORKER_DATABASE}" WITH (FORCE)`);
  } finally {
    await client.end();
  }
}

/** Recrée la base, lance la spec seule, et rend le dossier de ses PDF. */
async function emit(label, tree, out) {
  console.log(`\n▸ ${label} — ${tree}`);
  await dropDatabase();
  const env = {
    ...process.env,
    DATABASE_LFD_URL: DATABASE_URL,
    E2E_WORKERS: "1",
    LFD_INVOICING_COMPARE_OUT: out,
    NODE_ENV: "test",
    NODE_OPTIONS: "--experimental-vm-modules --max-old-space-size=4096",
  };
  const api = join(tree, API);
  run("pnpm", ["db:test:setup"], { cwd: api, env });
  run("pnpm", ["exec", "jest", "-c", "jest.e2e.cjs", "--forceExit", SPEC], { cwd: api, env });
  return out;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function pdfsIn(dir) {
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".pdf")) : [];
}

/** Déplie les deux PDF, écrit leurs vues, et montre le diff de chaque vue qui diffère. */
function showDifference(name, leftFile, rightFile, workdir) {
  const left = pdfViews(readFileSync(leftFile));
  const right = pdfViews(readFileSync(rightFile));
  const base = join(workdir, "diff", name.replace(/\.pdf$/u, ""));
  for (const [side, views] of [
    ["ref", left],
    ["head", right],
  ]) {
    mkdirSync(join(base, side), { recursive: true });
    for (const [view, text] of Object.entries(views)) {
      // Le XML est du texte UTF-8 ; les flux et le squelette, des octets lus en latin1.
      writeFileSync(join(base, side, view), text, view.endsWith(".xml") ? "utf8" : "latin1");
    }
  }
  for (const view of differingViews(left, right)) {
    const diff = spawnSync(
      "git",
      [
        "diff",
        "--no-index",
        "--no-color",
        "--text",
        join(base, "ref", view),
        join(base, "head", view),
      ],
      { encoding: "utf8" },
    );
    const lines = diff.stdout.split("\n");
    console.log(`\n  ── ${name} · ${view} ──`);
    console.log(lines.slice(0, DIFF_LINES).join("\n"));
    if (lines.length > DIFF_LINES) {
      console.log(`  … ${String(lines.length - DIFF_LINES)} lignes de plus dans ${base}`);
    }
  }
}

/** Compare les deux dossiers ; rend le nombre de différences. */
function compare(refOut, headOut, workdir) {
  const names = [...new Set([...pdfsIn(refOut), ...pdfsIn(headOut)])].sort();
  if (names.length === 0) {
    throw new Refusal("aucun PDF émis : la spec n'a rien écrit.");
  }
  let differences = 0;
  console.log("\n▸ comparaison, octet pour octet");
  for (const name of names) {
    const left = join(refOut, name);
    const right = join(headOut, name);
    if (!existsSync(left) || !existsSync(right)) {
      differences += 1;
      console.log(
        `  ✗ ${name} — absent ${existsSync(left) ? "de la copie courante" : "de la référence"}`,
      );
      continue;
    }
    if (sha256(left) === sha256(right)) {
      console.log(`  ✓ ${name}`);
      continue;
    }
    differences += 1;
    console.log(`  ✗ ${name} — les octets diffèrent`);
    showDifference(name, left, right, workdir);
  }
  return differences;
}

async function main(argv) {
  const keep = argv.includes("--keep");
  const ref = argv.find((arg) => !arg.startsWith("--"));
  if (ref === undefined) {
    throw new Refusal("usage : pnpm tool invoicing:compare <ref> [--keep]");
  }
  const sha = git(["rev-parse", "--verify", `${ref}^{commit}`]);
  refuseIfJestRuns();
  const workdir = mkdtempSync(join(tmpdir(), "invoicing-compare-"));
  console.log(`▸ référence ${sha.slice(0, 9)} contre la copie courante ; dossier ${workdir}`);
  let tree = null;
  try {
    tree = prepareReference(sha, workdir);
    buildPackages(tree);
    buildPackages(ROOT);
    const refOut = await emit(`la référence ${sha.slice(0, 9)}`, tree, join(workdir, "pdf-ref"));
    const headOut = await emit("la copie courante", ROOT, join(workdir, "pdf-head"));
    const differences = compare(refOut, headOut, workdir);
    console.log(
      differences === 0
        ? "\n✓ tous les PDF sont identiques."
        : `\n✗ ${String(differences)} PDF diffèrent ; leurs vues dépliées sont dans ${join(workdir, "diff")}.`,
    );
    return differences === 0 ? 0 : 1;
  } finally {
    if (tree !== null && !keep) {
      spawnSync("git", ["worktree", "remove", "--force", tree], { cwd: ROOT, stdio: "inherit" });
    }
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error) => {
    console.error(
      `\n✗ ${error instanceof Refusal ? error.message : String(error?.stack ?? error)}`,
    );
    process.exit(2);
  },
);
