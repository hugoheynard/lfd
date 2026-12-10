/** Les deux espaces du back-office — fermés, donc une faute de frappe ne compile pas. */
export type AppSpaceKey = 'lfc' | 'finance';

/**
 * Un **espace** du back-office : un menu principal à lui, et les adresses qui
 * l'ouvrent.
 *
 * Finance est la société — ses entités, ses factures, son personnel ; La Folie
 * Coffee est l'application qu'elle exploite. L'espace ouvert se lit sur
 * l'adresse, jamais dans un état retenu : un lien collé, une notification de
 * la cloche ou le bouton « précédent » ouvrent le bon menu sans rien savoir du
 * sélecteur (`documentation/comptabilite/plan-espace-lfd-et-espace-lfc.md`, § 2.4).
 */
export interface AppSpace {
  readonly key: AppSpaceKey;
  /** Le nom qui suit la pastille, menu déployé, et dans la liste du sélecteur. */
  readonly label: string;
  /** La pastille : trois lettres au plus, elle tient dans le rail replié. */
  readonly mark: string;
  /** Où mène le choix de l'espace dans le sélecteur. */
  readonly landing: string;
  /** Les débuts d'adresse qui appartiennent à l'espace. */
  readonly prefixes: readonly string[];
}

/**
 * La table des espaces. LFC n'a pas de préfixe : il est l'espace par défaut,
 * et tout ce qui n'est pas nommé ailleurs lui revient — les entrées de pied
 * (documentation, réglages, app mobile) comprises.
 */
export const APP_SPACES: readonly AppSpace[] = [
  { key: 'lfc', label: 'La Folie Coffee', mark: 'LFC', landing: '/', prefixes: [] },
  {
    key: 'finance',
    label: 'Finance',
    mark: 'FIN',
    landing: '/finance',
    // L'Admin y est rangée parce que le personnel est celui de la société
    // (décidé par Hugo le 2026-12-10, Q2) ; ses adresses ne bougent pas.
    prefixes: ['/finance', '/admin'],
  },
];

/** L'espace par défaut, quand aucun préfixe ne reconnaît l'adresse. */
export const DEFAULT_APP_SPACE: AppSpaceKey = 'lfc';

/**
 * L'espace auquel une adresse appartient. Le plus long préfixe gagne, et un
 * préfixe ne reconnaît qu'un segment entier : `/financement` n'est pas
 * `/finance`.
 */
export function spaceOfUrl(url: string): AppSpaceKey {
  const path = url.split(/[?#]/, 1)[0] ?? '';
  let best: { readonly key: AppSpaceKey; readonly length: number } | null = null;
  for (const space of APP_SPACES) {
    for (const prefix of space.prefixes) {
      const matches = path === prefix || path.startsWith(`${prefix}/`);
      if (matches && (best === null || prefix.length > best.length)) {
        best = { key: space.key, length: prefix.length };
      }
    }
  }
  return best?.key ?? DEFAULT_APP_SPACE;
}
