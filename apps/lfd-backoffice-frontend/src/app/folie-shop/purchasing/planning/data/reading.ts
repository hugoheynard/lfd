import { signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';

/**
 * **Une lecture et ses trois états** : en cours (ni valeur ni refus), refusée
 * avec les mots du serveur, ou lue. Une réponse en retard ne remplace pas la
 * bonne ; une relecture refusée efface la valeur, qui ne serait plus sûre.
 */
export class Reading<T> {
  private readonly read: () => Promise<T>;
  private readonly held = signal<T | null>(null);
  private readonly refused = signal<string | null>(null);
  private latest = 0;
  readonly value = this.held.asReadonly();
  readonly failure = this.refused.asReadonly();

  constructor(read: () => Promise<T>) {
    this.read = read;
  }

  /** Repart de rien : une autre question, ou un nouvel essai. */
  async restart(): Promise<void> {
    this.held.set(null);
    await this.refresh();
  }

  /** Relit en gardant la valeur à l'écran jusqu'à la réponse. */
  async refresh(): Promise<void> {
    this.latest += 1;
    const current = this.latest;
    this.refused.set(null);
    try {
      const value = await this.read();
      if (current === this.latest) {
        this.held.set(value);
      }
    } catch (error) {
      if (current === this.latest) {
        this.held.set(null);
        this.refused.set(httpErrorMessage(error, 'Le serveur ne répond pas.'));
      }
    }
  }
}
