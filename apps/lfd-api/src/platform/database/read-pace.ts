import { currentTransaction } from "./transaction.store.js";

/** Lance une lecture, au rythme que permet l'appelant. */
export type StartRead = <Result>(read: () => Promise<Result>) => Promise<Result>;

/**
 * **Des lectures indépendantes, au bon rythme** : ensemble hors transaction,
 * l'une après l'autre dedans, où elles partagent une seule connexion que `pg`
 * ferait patienter en silence.
 *
 * Pour un adaptateur appelé des deux côtés : la base est distante, et cinq
 * lectures à la file coûtent cinq allers-retours au lieu d'un.
 *
 * ```ts
 * const start = readPace();
 * const [a, b] = await Promise.all([start(() => readA()), start(() => readB())]);
 * ```
 */
export function readPace(): StartRead {
  if (currentTransaction() === undefined) {
    return (read) => read();
  }
  let previous: Promise<unknown> = Promise.resolve();
  return (read) => {
    const next = previous.then(read);
    previous = next;
    return next;
  };
}
