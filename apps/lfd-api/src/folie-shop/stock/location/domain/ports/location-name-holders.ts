/**
 * **Qui porte déjà ce nom ?** Un agrégat ne voit pas les autres emplacements.
 * Étroit (ISP) : renommer et rouvrir n'ont besoin que de ça.
 */
export abstract class LocationNameHolders {
  /** Un autre emplacement en service que `exceptId` porte ce nom, majuscules confondues. */
  abstract nameTaken(name: string, exceptId: string): Promise<boolean>;
}
