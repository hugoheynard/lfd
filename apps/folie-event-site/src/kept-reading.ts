/**
 * **Garder une lecture de l'API au bord** (`documentation/folie-event/plan-front.md`,
 * § 9 bis). Une lecture est **fraîche** soixante secondes ; elle est gardée une
 * heure, pour servir de secours si l'API tombe.
 *
 * Les données se gardent à part des pages : une mise en ligne change les pages,
 * pas ce que la base répond.
 */
export const FRESH_MS = 60_000;
export const RESCUE_SECONDS = 3_600;

/** Le cache de Cloudflare, réduit à ce qui sert ici. */
export type EdgeStore = Pick<Cache, 'match' | 'put' | 'delete'>;

/** Une lecture, et l'instant où elle a été faite : il date aussi la page qu'on en rend. */
export interface KeptReading<T> {
  readonly value: T;
  readonly readAt: number;
}

/** À changer quand la forme gardée change : l'ancienne ne se relit pas. */
const SHAPE = 'v1';
const READ_AT = 'x-read-at';
const CHECKED_AT = 'x-checked-at';

export const readingKey = (name: string): string =>
  `https://reading.invalid/${SHAPE}/${encodeURIComponent(name)}`;

/**
 * La lecture gardée si elle est fraîche, sinon une neuve ; la gardée encore si
 * l'API ne répond pas ; `null` si l'on n'a rien.
 *
 * Avant de relire, elle se redate : les visiteurs suivants gardent l'ancienne
 * pendant qu'un seul relit, au lieu de partir tous ensemble vers la base.
 */
export async function keptReading<T>(
  store: EdgeStore,
  name: string,
  now: number,
  read: () => Promise<T>,
): Promise<KeptReading<T> | null> {
  const key = readingKey(name);
  const held = await store.match(key);
  const kept = held === undefined ? null : await open<T>(held);
  if (kept !== null && now - kept.checkedAt < FRESH_MS) {
    return kept;
  }
  if (kept !== null) {
    await store.put(key, sealed(kept.value, kept.readAt, now));
  }
  try {
    const value = await read();
    await store.put(key, sealed(value, now, now));
    return { value, readAt: now };
  } catch (error) {
    console.error(`[${name}] lecture impossible : ${String(error)}`);
    return kept !== null && now - kept.readAt < RESCUE_SECONDS * 1000 ? kept : null;
  }
}

function sealed(value: unknown, readAt: number, checkedAt: number): Response {
  return Response.json(value, {
    headers: {
      'cache-control': `public, max-age=${RESCUE_SECONDS}`,
      [READ_AT]: String(readAt),
      [CHECKED_AT]: String(checkedAt),
    },
  });
}

async function open<T>(held: Response): Promise<KeptReading<T> & { readonly checkedAt: number }> {
  return {
    value: await held.json<T>(),
    readAt: Number(held.headers.get(READ_AT)),
    checkedAt: Number(held.headers.get(CHECKED_AT)),
  };
}
