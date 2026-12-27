/**
 * **« Ce plan attend-il un arrêt à la main ? »** — port de LECTURE que le
 * fournil déclare et implémente, pour le commerce
 * (`documentation/fournil/arret-du-plan.md`).
 *
 * Vrai en mode manuel, quand le plan est encore ouvert, que la journée n'est pas
 * un jour fermé et que l'arrêt de secours n'a pas sonné. La saisie de l'équipe
 * entre alors au plan malgré l'heure limite, rattrapage compris. L'appelant ne
 * pose la question que si l'heure limite ou le « jour même » retient la saisie.
 * Jamais une réponse à donner à un client : l'heure limite le ferme dans les
 * deux modes.
 *
 * Sans verrou : la réponse peut vieillir d'un instant, et l'admission se
 * reprend sous le verrou de la journée par `PlanAdmissionDesk`.
 */
export abstract class PlanAwaitingArrestReader {
  /** `day` : la journée servie, `AAAA-MM-JJ`. */
  abstract awaitsManualArrest(day: string): Promise<boolean>;
}
