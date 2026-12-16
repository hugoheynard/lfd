import { computed, signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';

/** Les lignes d'une page ; l'API en accepte 200 au plus (vérifié le 2026-12-16). */
export const VALUE_PAGE_SIZE = 50;

export interface PageQuery {
  readonly offset: number;
  readonly limit: number;
}

/**
 * **Une lecture paginée de la valeur** : la première charge, les suivantes
 * gardent la page d'avant à l'écran tant que la nouvelle n'est pas là. Un refus
 * garde les mots du serveur. **1 appel** par page.
 */
export class PagedReading<T extends { readonly count: number }> {
  private readonly read: (page: PageQuery) => Promise<T>;
  private readonly held = signal<T | null>(null);
  private readonly refused = signal<string | null>(null);
  private readonly shown = signal(1);
  readonly value = this.held.asReadonly();
  readonly failure = this.refused.asReadonly();
  readonly page = this.shown.asReadonly();
  readonly count = computed(() => this.held()?.count ?? 0);
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor(read: (page: PageQuery) => Promise<T>) {
    this.read = read;
  }

  /** Une autre question : la réponse d'avant n'y répond plus, elle s'efface. */
  async restart(): Promise<void> {
    this.held.set(null);
    await this.open(1);
  }

  async open(page: number): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.refused.set(null);
    try {
      const value = await this.read({
        offset: (page - 1) * VALUE_PAGE_SIZE,
        limit: VALUE_PAGE_SIZE,
      });
      if (reading === this.reading) {
        this.held.set(value);
        this.shown.set(page);
      }
    } catch (error) {
      if (reading === this.reading) {
        this.refused.set(httpErrorMessage(error, 'Le serveur ne répond pas.'));
      }
    }
  }
}
