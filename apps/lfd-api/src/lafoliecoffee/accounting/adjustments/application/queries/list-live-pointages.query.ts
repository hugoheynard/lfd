/** Les pointages en cours de ces commandes — la colonne « Pointée » des listes. */
export class ListLivePointagesQuery {
  constructor(readonly orderIds: readonly string[]) {}
}
