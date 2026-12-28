import { Injectable, signal } from '@angular/core';

/** Au-delà, l'écran « prêt » demande de régler l'heure du téléphone. */
export const CLOCK_TOLERANCE_MS = 2 * 60_000;

/**
 * **L'heure de la porte** : celle du téléphone, corrigée par le serveur. Un
 * téléphone mal réglé finirait la séance trop tôt, ou daterait mal ses passages.
 */
@Injectable({ providedIn: 'root' })
export class DoorClock {
  private readonly shift = signal(0);
  /** Ce que l'on ajoute à l'horloge du téléphone, en millisecondes. */
  readonly offset = this.shift.asReadonly();

  now(): Date {
    return new Date(Date.now() + this.shift());
  }

  /** Reprend la correction gardée, tant qu'aucune réponse n'en donne une neuve. */
  resume(offset: number): void {
    this.shift.set(offset);
  }

  /** L'en-tête `Date` d'une réponse reconnue comme la nôtre, et l'aller-retour qui l'a portée. */
  learn(date: string | null, from: number, to: number): void {
    const said = date === null ? Number.NaN : Date.parse(date);
    if (!Number.isNaN(said)) {
      this.shift.set(Math.round(said - (from + to) / 2));
    }
  }
}
