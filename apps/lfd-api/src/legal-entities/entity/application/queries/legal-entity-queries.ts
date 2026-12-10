/**
 * Les octets du **logo** d'une entité, pour les servir à l'écran.
 *
 * Elle prend l'identifiant de l'ENTITÉ, jamais la clé de stockage : c'est la
 * différence entre « montre-moi le logo de cette entité » et « sers-moi cet
 * objet-là », et la seconde formulation est celle qui finit par servir n'importe
 * quel objet du bucket.
 */
export class GetLegalEntityLogoQuery {
  constructor(readonly legalEntityId: string) {}
}

/**
 * **La fiche d'une société**, au format société seul — ce que la fiche Finance
 * charge sans passer par le commerce.
 */
export class GetLegalEntityRecordQuery {
  constructor(readonly legalEntityId: string) {}
}

/** **Toutes les sociétés**, archivées comprises, au format société seul. */
export class ListLegalEntityRecordsQuery {}
