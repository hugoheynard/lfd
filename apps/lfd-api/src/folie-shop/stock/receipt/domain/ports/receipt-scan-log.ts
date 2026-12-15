/**
 * Les lectures déjà reçues d'une réception (`plan-stock.md`, § 6) : le poste
 * renvoie ses lots quand le réseau revient, et une lecture connue ne se
 * recompte pas. À lire sous le verrou de la réception ; la clé unique
 * `(réception, lecture)` de la base tient la même règle en dernier.
 */
export abstract class ReceiptScanLog {
  /** Celles de `scanIds` qui sont déjà écrites. */
  abstract known(receiptId: string, scanIds: readonly string[]): Promise<ReadonlySet<string>>;
}
