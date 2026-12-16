import type { AgentReadView } from '@lfd/backoffice-contracts';

/** L'adresse composée d'une lecture, et les filtres qui partent en requête. */
export interface AgentReadRequest {
  readonly url: string;
  readonly filters: Readonly<Record<string, string>>;
}

const PARAMETER = /:(\w+)/gu;

/** `:id` de `/admin/orders/:id`. */
export function pathParametersOf(path: string): readonly string[] {
  return [...path.matchAll(PARAMETER)].map((match) => match[1] ?? '');
}

/**
 * Compose l'adresse d'une lecture de l'annuaire.
 *
 * 🔴 L'adresse vient du GABARIT, jamais de l'agent : chaque valeur est encodée,
 * et `.` ou `..` sont refusés — le navigateur les résoudrait, et la requête
 * partirait vers une autre route.
 *
 * @throws {Error} route absente de l'annuaire, paramètre manquant ou inconnu.
 */
export function agentReadRequest(
  directory: readonly AgentReadView[],
  path: string,
  params: Readonly<Record<string, unknown>>,
): AgentReadRequest {
  const read = directory.find((entry) => entry.path === path);
  if (read === undefined) {
    throw new Error(
      `« ${path} » n'est pas une lecture permise : prendre un chemin rendu par read_find, tel quel.`,
    );
  }
  const values = new Map(
    Object.entries(params).map(([name, value]) => [name, textOf(name, value)]),
  );
  const url = path.replace(PARAMETER, (_, name: string) => {
    const value = values.get(name) ?? '';
    if (value === '' || value === '.' || value === '..') {
      throw new Error(`Le paramètre « ${name} » de ${path} est obligatoire.`);
    }
    values.delete(name);
    return encodeURIComponent(value);
  });
  if (read.filters === null && values.size > 0) {
    throw new Error(`${path} ne prend aucun filtre (reçu : ${[...values.keys()].join(', ')}).`);
  }
  return { url, filters: Object.fromEntries(values) };
}

function textOf(name: string, value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  throw new Error(`Le paramètre « ${name} » doit être un texte, un nombre ou un booléen.`);
}
