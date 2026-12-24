import type { SetupSnapshot } from "../entities/seating-setup.js";

export abstract class SeatingSetupReader {
  /** Celles d'un espace, archivées comprises, celles en service d'abord. */
  abstract ofRoom(roomId: string): Promise<readonly SetupSnapshot[]>;

  /** Celles en service de ces espaces, par nom. */
  abstract inServiceOf(roomIds: readonly string[]): Promise<readonly SetupSnapshot[]>;

  /** `null` : inconnue. Le lieu de son espace passe ensuite le mur, chez l'appelant. */
  abstract one(id: string): Promise<SetupSnapshot | null>;
}
