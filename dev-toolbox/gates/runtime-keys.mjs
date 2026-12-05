#!/usr/bin/env node
/**
 * Gate : **les variables d'environnement de l'API s'accordent d'un bout à
 * l'autre** — ce que la configuration lit, ce que le Worker transmet au
 * container (`RUNTIME_KEYS`), ce que le déploiement pose (la boucle
 * `for name in …` de `deploy_lfd_api.yml`), et ce que l'audit de démarrage
 * annonce (`capability-audit.ts`).
 *
 * ## Pourquoi
 *
 * La règle était tenue par deux specs jest
 * (`apps/lfd-api/container/__tests__/runtime-keys.spec.ts` et
 * `apps/lfd-api/src/platform/startup/__tests__/capability-audit.spec.ts`,
 * « chaque optionalString d'AppConfig est inventorié ou exempté »), qui ne
 * tournent qu'en CI. Trois runs ont échoué là après le push (vérifié le
 * 2026-12-05) : `SENTRY_DSN` transmis sans lecteur (47422301033), un nom lu
 * et non transmis (46672179233), `DATABASE_LFD_LISTEN_URL` lu sans ligne
 * d'audit (47517764070). La porte rejoue les mêmes comparaisons en quelques
 * millisecondes, au `pre-push`.
 *
 * ## Ce que la porte refuse
 *
 * 1. un nom lu par la configuration, ni transmis, ni dans `NOT_FORWARDED`,
 *    ni dans `SET_BY_WORKER` ;
 * 2. un nom transmis que la configuration ne lit pas ;
 * 3. un nom transmis que le déploiement ne pose pas, hors `NOT_DEPLOYED` ;
 * 4. un nom posé par le déploiement que le Worker ne transmet pas ;
 * 5. un nom de `NOT_FORWARDED` transmis quand même ;
 * 6. un `optionalString("…")` de la configuration absent de l'audit et de
 *    son `EXEMPTED`.
 *
 * Les listes d'exemption ne sont PAS recopiées ici : la porte les lit dans
 * les deux specs, qui restent la source et continuent de tourner. Une
 * exemption s'ajoute donc à un seul endroit.
 *
 * ## Ce qu'elle ne fait pas
 *
 * Elle compare des noms, pas des valeurs : une variable posée vide dans
 * GitHub passe. Elle ne vérifie pas que `worker.ts` pose vraiment les noms de
 * `SET_BY_WORKER` (la spec le fait). Pour l'audit, elle tient pour couvert
 * tout nom écrit dans `capability-audit.ts` — la spec, elle, exécute l'audit ;
 * la porte est donc un peu plus indulgente qu'elle.
 *
 * Usage : `pnpm gate runtime-keys`. Tests :
 * `node --test dev-toolbox/__tests__/runtime-keys.test.mjs`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const API = "apps/lfd-api";

/** Les fichiers lus, relatifs à la racine. */
export const FILES = {
  worker: `${API}/container/worker.ts`,
  workflow: ".github/workflows/deploy_lfd_api.yml",
  envReaders: `${API}/src/platform/config/env-readers.ts`,
  appConfig: `${API}/src/platform/config/app-config.ts`,
  sentry: `${API}/src/platform/observability/sentry-instrument.ts`,
  audit: `${API}/src/platform/startup/capability-audit.ts`,
  keysSpec: `${API}/container/__tests__/runtime-keys.spec.ts`,
  auditSpec: `${API}/src/platform/startup/__tests__/capability-audit.spec.ts`,
};

/** Les occurrences `{ name, line }` d'un motif à un groupe, dans un texte décalé de `offset`. */
function occurrences(text, pattern, source = text, offset = 0) {
  return [...text.matchAll(pattern)].map((match) => ({
    name: match[1],
    line: lineAt(source, offset + match.index),
  }));
}

/** Les noms de `RUNTIME_KEYS` dans `worker.ts`, ou `null` si le bloc est introuvable. */
export function forwardedKeys(worker) {
  const block = /const RUNTIME_KEYS = \[([\s\S]*?)\] as const;/.exec(worker);
  if (block === null) return null;
  const offset = block.index + block[0].indexOf(block[1]);
  return occurrences(block[1], /"([A-Z0-9_]+)"/g, worker, offset);
}

/** Les noms de la boucle `for name in … ; do` du workflow, ou `null`. */
export function deployedKeys(workflow) {
  const loop = /for name in ([A-Z][\s\S]*?); do/.exec(workflow);
  if (loop === null) return null;
  const offset = loop.index + loop[0].indexOf(loop[1]);
  return occurrences(loop[1], /([A-Z][A-Z0-9_]{2,})/g, workflow, offset);
}

/** Les noms entre guillemets que lit une source de configuration. */
export function configuredKeys(source) {
  return occurrences(source, /"([A-Z][A-Z0-9_]{2,})"/g);
}

/** Les `optionalString("…")` d'une source de configuration. */
export function optionalSettings(source) {
  return occurrences(source, /optionalString\("([A-Z0-9_]+)"\)/g);
}

/** Les clés d'un `const NOM … = { … };` ou `new Set([ … ])` d'une spec, ou `null`. */
export function listedKeys(spec, constant) {
  const record = new RegExp(`const ${constant}\\b[^=]*=\\s*\\{([\\s\\S]*?)\\n\\s*\\};`).exec(spec);
  if (record !== null) {
    return [...record[1].matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*:/gm)].map((match) => match[1]);
  }
  const set = new RegExp(`const ${constant} = new Set\\(\\[([\\s\\S]*?)\\]\\)`).exec(spec);
  if (set !== null) return [...set[1].matchAll(/"([A-Z0-9_]+)"/g)].map((match) => match[1]);
  return null;
}

/**
 * Le verdict, pur. `sources` porte le texte de chaque fichier de {@link FILES}.
 * Rend la liste des écarts `{ file, line?, message }`.
 */
export function verdict(sources) {
  const failures = [];
  const forwarded = forwardedKeys(sources.worker);
  const deployed = deployedKeys(sources.workflow);
  const lists = {
    notForwarded: listedKeys(sources.keysSpec, "NOT_FORWARDED"),
    setByWorker: listedKeys(sources.keysSpec, "SET_BY_WORKER"),
    notDeployed: listedKeys(sources.keysSpec, "NOT_DEPLOYED"),
    exempted: listedKeys(sources.auditSpec, "EXEMPTED"),
  };
  const unreadable = [
    [forwarded, FILES.worker, "`const RUNTIME_KEYS = [ … ] as const;` introuvable"],
    [deployed, FILES.workflow, "boucle `for name in … ; do` introuvable"],
    [lists.notForwarded, FILES.keysSpec, "`NOT_FORWARDED` introuvable"],
    [lists.setByWorker, FILES.keysSpec, "`SET_BY_WORKER` introuvable"],
    [lists.notDeployed, FILES.keysSpec, "`NOT_DEPLOYED` introuvable"],
    [lists.exempted, FILES.auditSpec, "`EXEMPTED` introuvable"],
  ].filter(([found]) => found === null || found.length === 0);
  for (const [, file, what] of unreadable) {
    // sans ligne : c'est l'absence même du bloc qui est le cas
    failures.push({
      file,
      message: `${what} (ou vide) — la porte ne lirait plus rien ; corriger son motif dans dev-toolbox/gates/runtime-keys.mjs`,
    });
  }
  if (unreadable.length > 0) return failures;

  const configSources = [
    [FILES.envReaders, sources.envReaders],
    [FILES.appConfig, sources.appConfig],
    [FILES.sentry, sources.sentry],
  ];
  const configured = configSources.flatMap(([file, source]) =>
    configuredKeys(source).map((hit) => ({ ...hit, file })),
  );
  if (configured.length === 0) {
    // sans ligne : aucun nom lu dans trois fichiers, il n'y a pas de ligne à montrer
    failures.push({
      file: FILES.appConfig,
      message: "aucun nom de variable lu dans la configuration — la porte ne lirait plus rien",
    });
    return failures;
  }
  const configuredNames = new Set(configured.map((hit) => hit.name));
  const forwardedNames = new Set(forwarded.map((hit) => hit.name));
  const deployedNames = new Set(deployed.map((hit) => hit.name));
  const notForwarded = new Set(lists.notForwarded);
  const setByWorker = new Set(lists.setByWorker);
  const notDeployed = new Set(lists.notDeployed);
  const exempted = new Set(lists.exempted);

  const seen = new Set();
  for (const hit of configured) {
    if (seen.has(hit.name)) continue;
    seen.add(hit.name);
    if (forwardedNames.has(hit.name) || notForwarded.has(hit.name) || setByWorker.has(hit.name)) {
      continue;
    }
    failures.push({
      file: hit.file,
      line: hit.line,
      message: `${hit.name} est lu par la configuration mais le Worker ne le transmet pas — l'ajouter à RUNTIME_KEYS (${FILES.worker}), ou à NOT_FORWARDED / SET_BY_WORKER avec sa raison (${FILES.keysSpec})`,
    });
  }
  for (const hit of forwarded) {
    if (!configuredNames.has(hit.name)) {
      failures.push({
        file: FILES.worker,
        line: hit.line,
        message: `${hit.name} est transmis au container mais aucune configuration ne le lit — le retirer de RUNTIME_KEYS, ou le lire dans env-readers.ts / app-config.ts`,
      });
    }
    if (!deployedNames.has(hit.name) && !notDeployed.has(hit.name)) {
      failures.push({
        file: FILES.worker,
        line: hit.line,
        message: `${hit.name} est transmis mais le déploiement ne le pose jamais — l'ajouter à la boucle \`for name in\` de ${FILES.workflow}, ou à NOT_DEPLOYED avec sa raison`,
      });
    }
    if (notForwarded.has(hit.name)) {
      failures.push({
        file: FILES.worker,
        line: hit.line,
        message: `${hit.name} est dans NOT_FORWARDED (ne doit pas franchir le Worker) et pourtant transmis — le retirer de RUNTIME_KEYS`,
      });
    }
  }
  for (const hit of deployed) {
    if (!forwardedNames.has(hit.name)) {
      failures.push({
        file: FILES.workflow,
        line: hit.line,
        message: `${hit.name} est posé par le déploiement mais le Worker ne le transmet pas — l'ajouter à RUNTIME_KEYS, ou le retirer de la boucle`,
      });
    }
  }

  const seenOptional = new Set();
  for (const [file, source] of configSources.slice(0, 2)) {
    for (const hit of optionalSettings(source)) {
      if (seenOptional.has(hit.name)) continue;
      seenOptional.add(hit.name);
      if (exempted.has(hit.name) || sources.audit.includes(hit.name)) continue;
      failures.push({
        file,
        line: hit.line,
        message: `${hit.name} est un réglage facultatif que l'audit de démarrage n'annonce pas — lui donner une ligne dans ${FILES.audit}, ou l'ajouter à EXEMPTED avec sa raison (${FILES.auditSpec})`,
      });
    }
  }
  return failures;
}

function main() {
  const root = process.cwd();
  const sources = Object.fromEntries(
    Object.entries(FILES).map(([key, path]) => {
      try {
        return [key, readFileSync(join(root, path), "utf8")];
      } catch {
        return [key, null];
      }
    }),
  );
  const missing = Object.entries(sources).filter(([, text]) => text === null);
  const failures =
    missing.length > 0
      ? missing.map(([key]) => ({
          // sans ligne : le fichier lui-même manque
          file: FILES[key],
          message: "introuvable — le fichier a déménagé ? corriger FILES dans runtime-keys.mjs",
        }))
      : verdict(sources);
  if (failures.length > 0) {
    console.error(`\n${FAIL} runtime-keys\n`);
    for (const failure of failures) flag(failure);
    console.error(
      `\n  ${failures.length} écart(s). Configuration, Worker, déploiement et audit doivent nommer les mêmes variables.\n`,
    );
    process.exit(1);
  }
  const forwarded = forwardedKeys(sources.worker) ?? [];
  console.log(
    `${OK} runtime-keys : ${forwarded.length} variable(s) transmises, accordées à la configuration, au déploiement et à l'audit.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
