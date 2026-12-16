/**
 * **Une lecture au poste** (`documentation/folie-shop/plan-stock.md`, § 6) :
 * ce qu'une personne a scanné, quand, et dans quel comptage. Son `scanId` est
 * tiré ici : renvoyée, la lecture ne se compte qu'une fois au serveur.
 */
export interface ScanReading {
  readonly scanId: string;
  /** La session de comptage : une réception, un prélèvement, un inventaire. */
  readonly sessionId: string;
  readonly userId: string;
  /** Pour dire, à l'écran, qui a lu ce qui attend. */
  readonly userName: string;
  readonly code: string;
  /** L'instant de la lecture, à l'horloge du poste. */
  readonly readAt: string;
  /** Ce que la session ajoute à la lecture : l'état de la pièce, l'adresse du prélèvement. */
  readonly context: Readonly<Record<string, string>>;
}

/** Une lecture gardée ; `position` dit l'ordre des lectures du poste. */
export interface QueuedReading extends ScanReading {
  readonly position: number;
}

/** Le plus long code que les routes de comptage acceptent (`TEXT_MAX_LENGTH`, vérifié le 2026-12-15). */
export const SCAN_CODE_MAX_LENGTH = 64;

/** Le plus de lectures que les routes de comptage acceptent par envoi (`READINGS_MAX`, vérifié le 2026-12-15). */
export const SCAN_BATCH_MAX = 500;

const TEXT_FIELDS = ['scanId', 'sessionId', 'userId', 'userName', 'code', 'readAt'] as const;

/** Ce que le navigateur rend est inconnu jusqu'ici : on ne renvoie pas ce qu'on ne sait pas lire. */
export function isQueuedReading(value: unknown): value is QueuedReading {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const context: unknown = Reflect.get(value, 'context');
  return (
    TEXT_FIELDS.every((field) => typeof Reflect.get(value, field) === 'string') &&
    typeof Reflect.get(value, 'position') === 'number' &&
    typeof context === 'object' &&
    context !== null &&
    Object.values(context).every((detail) => typeof detail === 'string')
  );
}

/**
 * Depuis combien de secondes la pièce a été lue. Le poste dit une **durée** :
 * son heure peut être fausse. `null` si son horloge a reculé depuis.
 */
export function readingAge({ readAt }: ScanReading, now: number): number | null {
  const seconds = Math.floor((now - Date.parse(readAt)) / 1_000);
  return seconds >= 0 ? seconds : null;
}

/** « 1 lecture », « 12 lectures ». */
export function readingsLabel(count: number): string {
  return `${String(count)} ${count > 1 ? 'lectures' : 'lecture'}`;
}

/** Les lectures qu'une même personne a laissées. */
export interface PersonReadings {
  readonly userId: string;
  readonly userName: string;
  readonly readings: readonly QueuedReading[];
}

/** Un groupe par personne, dans l'ordre de sa première lecture. */
export function readingsByPerson(readings: readonly QueuedReading[]): readonly PersonReadings[] {
  const people = new Map<string, PersonReadings>();
  for (const reading of readings) {
    const { userId, userName } = reading;
    const known = people.get(userId)?.readings ?? [];
    people.set(userId, { userId, userName, readings: [...known, reading] });
  }
  return [...people.values()];
}

/** « 12 lectures d’Ana attendent sa reconnexion sur ce poste. » */
export function leftReadingsLabel({ userName, readings }: PersonReadings): string {
  const of = /^[aeiouhàâäéèêëîïôöùûü]/iu.test(userName) ? 'd’' : 'de ';
  const verb = readings.length > 1 ? 'attendent' : 'attend';
  return `${readingsLabel(readings.length)} ${of}${userName} ${verb} sa reconnexion sur ce poste.`;
}
