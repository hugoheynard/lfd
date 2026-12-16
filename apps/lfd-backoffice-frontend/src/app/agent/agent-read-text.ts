import type { AgentReadView } from '@lfd/backoffice-contracts';

import { pathParametersOf } from './agent-read-request';

/** Au-delà, une réponse noierait la conversation de l'agent. */
const MAX_TEXT = 40_000;
/** Les éléments rendus d'une liste, sauf demande contraire. */
export const DEFAULT_ITEMS = 50;
const MAX_FOUND = 40;
/** Une table indexée par identifiant a autant de « champs » que de lignes. */
const MAX_NAMES = 60;
const MASK = '[masqué]';

/** Un jeton de retrait ou un secret : le lire suffit à s'en servir. */
const SECRET_KEY = /token|secret|password/iu;
/** Un IBAN entier, espaces compris. L'API n'en rend aucun en lecture ; ceci en est la ceinture. */
const IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/gu;

/** Minuscules, sans accent : « Échéance » se cherche par « echeance ». */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Les mots qui ne désignent rien : les exiger écarterait la bonne lecture. */
const EMPTY_WORDS = new Set(
  'a au aux avec d dans de des du en est et l la le les ou par pour qui quel quelle quels quelles sur un une'.split(
    ' ',
  ),
);

/** Les mots cherchés, sans accent ni pluriel : « les factures » trouve « facture ». */
const wordsOf = (query: string): readonly string[] =>
  plain(query)
    .split(/[^\p{L}\p{N}_/:-]+/u)
    .filter((word) => word !== '' && !EMPTY_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/u, '') : word));

/** Les lectures dont la description, le chemin, le nom, le droit ou un filtre portent tous les mots. */
export function foundText(directory: readonly AgentReadView[], query: string): string {
  const words = wordsOf(query);
  const matches = directory.filter((read) => {
    const text = plain(
      [
        read.description,
        read.path,
        read.handler,
        ...read.permissions,
        ...Object.keys(shapesOf(read)),
      ].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
  if (matches.length === 0) {
    return `Aucune lecture pour « ${query} » parmi ${directory.length}. Essayer un seul mot, en français (commande, facture, prélèvement) ou celui du chemin (orders, invoices, collection).`;
  }
  // La plus générale d'abord : `/admin/orders` avant ses dix sous-routes.
  const shown = [...matches]
    .sort((left, right) => depthOf(left) - depthOf(right) || left.path.localeCompare(right.path))
    .slice(0, MAX_FOUND)
    .map(lineOf);
  const omitted = matches.length - shown.length;
  return [
    `${matches.length} lecture(s) sur ${directory.length}${omitted > 0 ? `, ${omitted} NON MONTRÉE(S) : préciser` : ''}.`,
    ...shown,
  ].join('\n');
}

const depthOf = (read: AgentReadView): number => read.path.split('/').length;

function lineOf(read: AgentReadView): string {
  const required = read.filters?.['required'];
  const filters = Object.entries(shapesOf(read)).map(([name, shape]) => {
    const mandatory = Array.isArray(required) && required.includes(name);
    // Pas de `=` : Chrome retient une sortie qui ressemble à une chaîne de requête.
    return `${name}${mandatory ? '*' : ''} : ${shapeText(shape)}`;
  });
  const parameters = pathParametersOf(read.path);
  return [
    `${read.path} — ${read.description}`,
    ...(parameters.length === 0 ? [] : [`  dans le chemin : ${parameters.join(', ')}`]),
    ...(filters.length === 0 ? [] : [`  filtres (* obligatoire) : ${filters.join(' ; ')}`]),
  ].join('\n');
}

function shapesOf(read: AgentReadView): Readonly<Record<string, unknown>> {
  return recordOf(read.filters?.['properties']) ?? {};
}

function shapeText(shape: unknown): string {
  const { enum: values, description, pattern, type } = recordOf(shape) ?? {};
  if (Array.isArray(values)) return values.join('|');
  if (typeof description === 'string') return description;
  if (typeof pattern === 'string' && pattern.startsWith('^\\d{4}-\\d{2}-\\d{2}$')) {
    return 'AAAA-MM-JJ';
  }
  const format = recordOf(shape)?.['format'];
  return typeof format === 'string' ? format : typeof type === 'string' ? type : 'texte';
}

/**
 * La réponse d'une lecture, réduite aux champs demandés, listes bornées.
 *
 * Ce qui manque se DIT : une liste coupée en silence ferait répondre faux. Une
 * réponse encore trop longue rend sa forme au lieu d'un morceau illisible.
 */
export function answerText(
  answer: unknown,
  options: { readonly fields: readonly string[]; readonly items: number },
): string {
  const cuts: string[] = [];
  const masked = withoutSecrets(answer);
  const paths = options.fields.map((field) => field.split('.'));
  const picked = paths.length === 0 ? masked : pick(masked, paths);
  const bounded = bound(picked, options.items, '', cuts);
  const text = JSON.stringify(bounded, null, 1) ?? 'null';
  const notice = [
    ...(cuts.length === 0 ? [] : [`LISTES COUPÉES — ${cuts.join(' ; ')}`]),
    ...(paths.length === 0 ? [] : unknownFields([masked], paths, '')),
  ]
    .map((line) => `${line}\n`)
    .join('');
  if (text.length <= MAX_TEXT) {
    return `${notice}${text}`;
  }
  return `${notice}Réponse trop longue (${text.length} caractères) : demander des champs (fields) ou moins d'éléments (items). Sa forme :\n${outline(masked, '').join('\n')}`;
}

/** Garde les seuls chemins demandés ; une liste se traverse sans la nommer. */
function pick(value: unknown, paths: readonly (readonly string[])[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => pick(item, paths));
  }
  const record = recordOf(value);
  if (record === null || paths.some((path) => path.length === 0)) {
    return value;
  }
  const names = [...new Set(paths.map(([name]) => name ?? ''))];
  return Object.fromEntries(
    names.map((name) => [
      name,
      name in record
        ? pick(
            record[name],
            paths.filter(([first]) => first === name).map(([, ...rest]) => rest),
          )
        : '[champ absent]',
    ]),
  );
}

/**
 * Les champs demandés qu'aucun élément ne porte, et ceux qui existent au même
 * niveau : sans eux, il faudrait relire toute la réponse pour les connaître.
 * Des noms seulement, jamais une valeur. Un champ que quelques éléments n'ont
 * pas n'est pas inconnu.
 */
function unknownFields(
  values: readonly unknown[],
  paths: readonly (readonly string[])[],
  at: string,
): readonly string[] {
  const records = values.flatMap(recordsIn);
  if (records.length === 0 || paths.some((path) => path.length === 0)) {
    return [];
  }
  const existing = new Map<string, unknown[]>();
  for (const [name, inner] of records.flatMap((record) => Object.entries(record))) {
    const seen = existing.get(name);
    if (seen === undefined) existing.set(name, [inner]);
    else seen.push(inner);
  }
  const asked = [...new Set(paths.map(([name]) => name ?? ''))];
  const unknown = asked.filter((name) => !existing.has(name));
  const names = [...existing].map(([name, inner]) =>
    inner.some((value) => recordsIn(value).length > 0) ? `${name}.…` : name,
  );
  const omitted = names.length - MAX_NAMES;
  const known = `${names.slice(0, MAX_NAMES).join(', ')}${omitted > 0 ? `, et ${omitted} autres` : ''}`;
  return [
    ...(unknown.length === 0
      ? []
      : [
          `CHAMPS INCONNUS${at === '' ? '' : ` dans ${at}`} — ${unknown.join(', ')} ; existent : ${known}`,
        ]),
    ...asked.flatMap((name) =>
      unknownFields(
        existing.get(name) ?? [],
        paths.filter(([first]) => first === name).map(([, ...rest]) => rest),
        at === '' ? name : `${at}.${name}`,
      ),
    ),
  ];
}

/** Les objets d'une valeur, listes traversées ; aucun pour un texte ou un nombre. */
function recordsIn(value: unknown): readonly Readonly<Record<string, unknown>>[] {
  if (Array.isArray(value)) return value.flatMap(recordsIn);
  const record = recordOf(value);
  return record === null ? [] : [record];
}

function bound(value: unknown, items: number, path: string, cuts: string[]): unknown {
  if (Array.isArray(value)) {
    if (value.length > items) {
      cuts.push(`${path === '' ? 'la liste' : path} : ${items} sur ${value.length}`);
    }
    return value.slice(0, items).map((item) => bound(item, items, path, cuts));
  }
  const record = recordOf(value);
  return record === null
    ? value
    : Object.fromEntries(
        Object.entries(record).map(([name, inner]) => [
          name,
          bound(inner, items, path === '' ? name : `${path}.${name}`, cuts),
        ]),
      );
}

function withoutSecrets(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(IBAN, MASK);
  if (Array.isArray(value)) return value.map(withoutSecrets);
  const record = recordOf(value);
  return record === null
    ? value
    : Object.fromEntries(
        Object.entries(record).map(([name, inner]) => [
          name,
          SECRET_KEY.test(name) && typeof inner === 'string' ? MASK : withoutSecrets(inner),
        ]),
      );
}

/** Les champs d'une réponse, une ligne chacun : `orders[].reference : string`. */
function outline(value: unknown, path: string): readonly string[] {
  if (Array.isArray(value)) {
    return value.length === 0
      ? [`${path}[] : vide`]
      : [`${path}[] : ${value.length} élément(s)`, ...outline(value[0], `${path}[]`)];
  }
  const record = recordOf(value);
  return record === null
    ? [`${path} : ${value === null ? 'null' : typeof value}`]
    : Object.entries(record).flatMap(([name, inner]) =>
        outline(inner, path === '' ? name : `${path}.${name}`),
      );
}

function recordOf(value: unknown): Readonly<Record<string, unknown>> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : null;
}
