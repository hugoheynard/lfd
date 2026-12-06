import { isInsideTransaction } from "../database/transaction.store.js";
import { currentMemoWindow, type MemoWindow } from "./request-memo-window.js";

/**
 * **La mémoire d'une lecture, le temps d'une réponse HTTP** (plan
 * `documentation/caching-usage/plan-la-memoire-de-requete.md`).
 *
 * La même question au même lecteur, dans la même réponse, est lue une seule
 * fois : deux appels parallèles partagent la même promesse. Rien n'est servi
 * hors d'une réponse ouverte, dans une transaction, ni d'une génération ou
 * d'un nombre d'écritures à l'autre — une validation ou une écriture de la
 * requête fait relire. Une lecture rejetée n'est pas gardée.
 *
 * Chaque lecteur déclare une fois son `MemoScope` : ses promesses vivent dans
 * sa propre table, typée, et meurent avec la fenêtre.
 */
export class MemoScope<T> {
  private readonly byWindow = new WeakMap<MemoWindow, Map<string, Promise<T>>>();

  constructor(readonly name: string) {}

  /**
   * @param key la clé de la question, déjà normalisée par le lecteur.
   * @param writesInRequest le nombre d'écritures de la requête (`WriteSignal`).
   */
  read(key: string, writesInRequest: number | null, load: () => Promise<T>): Promise<T> {
    const window = currentMemoWindow();
    if (window === undefined || writesInRequest === null || isInsideTransaction()) {
      return load();
    }
    let memo = this.byWindow.get(window);
    if (memo === undefined) {
      memo = new Map();
      this.byWindow.set(window, memo);
    }
    const full = `${String(window.generation)}:${String(writesInRequest)}:${key}`;
    const known = memo.get(full);
    if (known !== undefined) {
      return known;
    }
    const table = memo;
    const reading = load();
    table.set(full, reading);
    reading.catch(() => {
      if (table.get(full) === reading) {
        table.delete(full);
      }
    });
    return reading;
  }
}
