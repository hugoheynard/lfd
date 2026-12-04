/**
 * Les fenêtres qu'on peut demander pour un code postal livré un jour donné —
 * ce que la boutique propose au choix de l'heure (plan
 * `plan-fenetres-par-zone.md`, lot Z3). La clé est le code postal, pas la
 * zone : la zone se résout ici par la règle même des frais et de la passation
 * (le préfixe le plus long), jamais par une copie de cette règle à l'écran.
 */
export class GetDeliveryDayWindowsQuery {
  constructor(
    readonly postalCode: string,
    /** Le jour servi, `YYYY-MM-DD`. */
    readonly day: string,
  ) {}
}
