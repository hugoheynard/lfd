/** Ce que « Scanner » du back-office envoie : un code d'ouverture, et la séance qu'il ouvre. */
export interface Arrival {
  readonly code: string;
  readonly sessionId: string;
}

/**
 * Lu après le `#` de l'adresse, que le navigateur n'envoie à aucun serveur : le code n'entre
 * dans aucun journal. `null` : on est venu sans.
 */
export function arrivalIn(hash: string): Arrival | null {
  const params = new URLSearchParams(hash.replace(/^#/u, ''));
  const [code, sessionId] = [params.get('ouvrir')?.trim(), params.get('seance')?.trim()];
  return code === undefined || code === '' || sessionId === undefined || sessionId === ''
    ? null
    : { code, sessionId };
}

/** Le code quitte l'adresse avant de servir : ni l'historique ni un lien partagé ne le gardent. */
export function takeArrival(view: Window): Arrival | null {
  const { hash, pathname, search } = view.location;
  if (hash !== '') {
    view.history.replaceState(null, '', pathname + search);
  }
  return arrivalIn(hash);
}
