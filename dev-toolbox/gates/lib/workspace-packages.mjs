/**
 * Les dossiers de paquets d'un groupe du workspace (`apps/`, `packages/`).
 *
 * Un dossier qui porte un `package.json` est un paquet ; un dossier qui n'en
 * porte pas REGROUPE des paquets (`packages/contracts/` : `shared/`, `shop/`,
 * `backoffice/`, cf. `pnpm-workspace.yaml`) et se lit un niveau plus bas.
 * Énumérer un seul niveau ferait taire une porte sur les paquets regroupés
 * sans que rien ne le dise.
 *
 * @param {string} root la racine du dépôt (absolue)
 * @param {string} group `apps` ou `packages`
 * @returns {string[]} chemins absolus, triés
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function workspacePackageDirs(root, group) {
  const base = join(root, group);
  if (!existsSync(base)) return [];
  const found = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "node_modules" || entry.name.startsWith("."))
      continue;
    const dir = join(base, entry.name);
    if (existsSync(join(dir, "package.json"))) {
      found.push(dir);
      continue;
    }
    for (const inner of readdirSync(dir, { withFileTypes: true })) {
      if (inner.isDirectory() && existsSync(join(dir, inner.name, "package.json"))) {
        found.push(join(dir, inner.name));
      }
    }
  }
  return found.sort();
}
