/**
 * **Signaler les transferts en retard** (`plan-stock.md`, § 10.2). La passe
 * nocturne du Worker n'appelle qu'une route, celle des conteneurs : les achats
 * demandent au stock de faire sa part dans le même passage.
 */
export abstract class LateTransfersSweep {
  /** @returns les retards signalés par ce passage, pas ceux qu'un autre avait déjà dits. */
  abstract sweep(): Promise<number>;
}
