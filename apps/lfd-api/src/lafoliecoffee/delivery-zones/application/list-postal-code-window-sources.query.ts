/**
 * La source des fenêtres de la zone de chaque code postal — ce que la fiche
 * client lit pour griser les fenêtres du commercial qu'une zone générée
 * remplace. Plusieurs codes en un appel : une société a plusieurs adresses.
 */
export class ListPostalCodeWindowSourcesQuery {
  constructor(readonly postalCodes: readonly string[]) {}
}
