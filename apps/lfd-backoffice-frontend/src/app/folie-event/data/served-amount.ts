import { signal } from '@angular/core';

/**
 * **Le montant d'une sélection, lu au serveur** : l'écran ne somme rien. Une
 * réponse en retard sur la sélection est jetée ; `null` tant que le montant de
 * la sélection affichée n'est pas connu, et rien ne se valide d'ici là.
 */
export class ServedAmount {
  private readonly value = signal<number | null>(null);
  private readonly missed = signal(false);
  private asked = 0;

  readonly cents = this.value.asReadonly();
  /** La dernière lecture a échoué. */
  readonly failed = this.missed.asReadonly();

  /** `read` à `null` : rien n'est choisi, rien à lire. */
  async follow(read: (() => Promise<number>) | null): Promise<void> {
    const turn = ++this.asked;
    this.value.set(null);
    this.missed.set(false);
    if (read === null) {
      return;
    }
    try {
      const cents = await read();
      if (turn === this.asked) {
        this.value.set(cents);
      }
    } catch {
      if (turn === this.asked) {
        this.missed.set(true);
      }
    }
  }
}
