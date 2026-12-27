/** **Créer un événement** — le popover « Créer un événement » (nom et jours). */
export class DeclareEventCommand {
  constructor(
    readonly name: string,
    /** Le premier jour, `AAAA-MM-JJ` — le domaine refuse une date qui n'existe pas. */
    readonly date: string,
    /** Le dernier jour, ou `null` pour un événement d'un seul jour. */
    readonly endDate: string | null,
    /** L'identité staff, résolue par le guard. Jamais dans la charge utile. */
    readonly staffUserId: string,
    /** La clé que l'écran a fabriquée pour ce geste : un envoi rejoué ne crée qu'un événement. */
    readonly intentKey: string,
  ) {}
}
