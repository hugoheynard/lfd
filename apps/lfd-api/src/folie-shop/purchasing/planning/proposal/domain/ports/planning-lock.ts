/** Un verrou tenu jusqu'à la fin de la transaction du geste : deux propositions ne se prennent pas ensemble. */
export abstract class PlanningLock {
  abstract hold(): Promise<void>;
}
