import type { DeliveryNoteVersionCause } from "../services/delivery-note-version.js";

/** Le bon dont une version se fige : de quoi le retrouver pour le composer. */
export interface KeptDeliveryNote {
  readonly id: string;
  readonly orderId: string;
  readonly number: string;
}

/**
 * **Fige une version d'un bon** quand elle devient courante (`documentation/commandes/reliquat/reliquat.md`, § 7) —
 * appelé par le dépôt des bons, sous l'écriture, dans la même transaction :
 * aucun écrivain ne peut l'oublier.
 *
 * L'implémentation compose le BL client avec LE MÊME composeur que la route
 * du PDF : la version figée est le papier qu'on aurait imprimé à cet instant.
 * Une version déjà figée n'est pas réécrite.
 */
/** Une version d'un bon à figer : le bon, sa version, pourquoi. */
export interface KeptDeliveryNoteVersion {
  readonly note: KeptDeliveryNote;
  readonly contentVersion: number;
  readonly cause: DeliveryNoteVersionCause;
}

export abstract class DeliveryNoteVersionKeeper {
  abstract keep(
    note: KeptDeliveryNote,
    contentVersion: number,
    cause: DeliveryNoteVersionCause,
  ): Promise<void>;

  /**
   * {@link keep} **par lot** — les bons nés à l'arrêt du plan, tous dans la
   * même transaction. Le défaut fige un à un ; le gardien réel compose et
   * range le lot en un nombre de requêtes qui ne dépend pas de sa taille.
   */
  async keepMany(versions: readonly KeptDeliveryNoteVersion[]): Promise<void> {
    for (const version of versions) {
      await this.keep(version.note, version.contentVersion, version.cause);
    }
  }
}
