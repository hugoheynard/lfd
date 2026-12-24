/**
 * Écrit `service-worker.js` dans le build : le worker, sa version (l'empreinte
 * de tous les fichiers) et la liste de ce qu'il garde. À lancer après `ng build`.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE = join(ROOT, 'src/service-worker/service-worker.ts');
const WORKER = 'service-worker.js';
/** Servie à `/` : l'hébergeur renvoie `/index.html` vers elle. */
const PAGE = 'index.html';
/** Lus par l'hébergeur, jamais servis. */
const NOT_SERVED = new Set(['_headers', WORKER]);

/** Les fichiers du build, en adresses, et l'empreinte de l'ensemble. */
export function describeBuild(directory) {
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((file) => !NOT_SERVED.has(file))
    .sort();
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file).update(readFileSync(join(directory, file)));
  }
  return {
    version: hash.digest('hex').slice(0, 16),
    files: files.map((file) => (file === PAGE ? '/' : `/${file}`)),
  };
}

export function writeServiceWorker(directory) {
  const build = describeBuild(directory);
  const { outputText } = ts.transpileModule(readFileSync(SOURCE, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
      removeComments: true,
    },
  });
  // Le worker n'importe que des types : il ne reste qu'un `export {}`, qu'un script classique refuse.
  const script = outputText.replace(/^export \{\};\s*$/mu, '');
  writeFileSync(join(directory, WORKER), `const BUILD = ${JSON.stringify(build)};\n${script}`);
  return build;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version, files } = writeServiceWorker(join(ROOT, 'dist/folie-event-door/browser'));
  console.log(`service-worker.js : version ${version}, ${files.length} fichiers gardés.`);
}
