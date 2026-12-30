import { firstValueFrom, from, type Observable, timeout } from 'rxjs';

/**
 * Au-delà, la lecture du stock est tenue pour perdue. Courte : elle ne retient
 * pas la vente, le serveur juge le stock à la validation.
 */
export const SHELF_READ_TIMEOUT_MS = 8_000;

/**
 * Au-delà, l'estimation est tenue pour perdue. Plus longue que celle du stock :
 * sans total, la commande ne part pas.
 */
export const ESTIMATE_TIMEOUT_MS = 15_000;

/**
 * **Une lecture qui finit toujours**, par sa réponse ou par un échec. Une
 * réponse perdue sur un réseau de téléphone laisse sinon la promesse pendante
 * sans fin, et l'écran sur « Lecture… » sans geste de sortie.
 */
export function boundedRead<T>(read: Promise<T>, limitMs: number): Promise<T> {
  return firstValueFrom(from(read).pipe(timeout({ first: limitMs })));
}

/** La même borne sur un flux : la requête en vol est annulée à l'échéance. */
export function boundedEstimate<T>(estimate: Observable<T>): Observable<T> {
  return estimate.pipe(timeout({ first: ESTIMATE_TIMEOUT_MS }));
}
