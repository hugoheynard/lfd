import { Injectable } from "@nestjs/common";

/**
 * Le filet : un passage complet au moins toutes les 15 minutes. Le numéro de
 * la journée ne couvre pas tout ce que le passage lit (réglages de tranche et
 * de marge, problèmes, catalogue) ; un changement qu'il ne voit pas est pris
 * au plus tard à ce terme.
 */
export const FULL_ROUND_AT_LEAST_EVERY_MS = 15 * 60_000;

/** Ce que le dernier passage complet d'une journée a laissé. */
export interface RememberedRound {
  /** Le numéro de la journée, lu AVANT ce passage complet. */
  readonly version: number;
  /** L'instant de ce passage complet. */
  readonly at: Date;
  /** La prochaine échéance d'un palier, ou `null` s'il n'y en a plus. */
  readonly nextDue: Date | null;
  /** La journée était-elle arrêtée ? Le rapport d'un passage sauté le redit. */
  readonly arrested: boolean;
}

/**
 * **La mémoire du passage du toujours vert**
 * (`documentation/fournil/les-niveaux-de-suivi.md`, « Décider avant de charger »).
 *
 * Par journée, ce qu'a laissé le dernier passage complet. Le passage suivant
 * peut alors se reposer sans recharger la journée, si son numéro n'a pas
 * bougé, si aucun palier n'est devenu échu et si le filet n'est pas atteint.
 *
 * En mémoire de l'instance, et c'est voulu : une instance qui redémarre ou un
 * autre conteneur n'ont rien retenu, et leur premier passage est complet. Ne
 * rien savoir ne fait jamais sauter un passage.
 */
@Injectable()
export class AlwaysGreenRoundMemory {
  private readonly rounds = new Map<string, RememberedRound>();

  /** Le dernier passage complet de la journée, s'il permet de se reposer maintenant. */
  restingOn(serviceDay: string, version: number, now: Date): RememberedRound | null {
    const round = this.rounds.get(serviceDay);
    if (round === undefined || round.version !== version) {
      return null;
    }
    if (now.getTime() - round.at.getTime() >= FULL_ROUND_AT_LEAST_EVERY_MS) {
      return null;
    }
    if (round.nextDue !== null && round.nextDue.getTime() <= now.getTime()) {
      return null;
    }
    return round;
  }

  /** Retient un passage complet réussi. */
  remember(serviceDay: string, round: RememberedRound): void {
    this.rounds.set(serviceDay, round);
  }

  /** Oublie les journées qui ne sont plus aujourd'hui ni demain. */
  keepOnly(serviceDays: readonly string[]): void {
    for (const day of [...this.rounds.keys()]) {
      if (!serviceDays.includes(day)) {
        this.rounds.delete(day);
      }
    }
  }
}
