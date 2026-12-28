import { computed, signal } from '@angular/core';
import type { FolieEventCardAccountsView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

type Read = () => Promise<FolieEventCardAccountsView>;

/**
 * **Les comptes de carte prêts**, lus pour un événement ou pour une société. Une
 * réponse en retard sur la dernière demande est jetée ; un échec se dit, sans
 * empêcher d'enregistrer le reste.
 */
export class CardAccounts {
  private readonly names = signal<readonly string[] | null>(null);
  private readonly failure = signal<string | null>(null);
  private read: Read | null = null;
  private asked = 0;

  /** `null` tant qu'on ne les connaît pas. */
  readonly ready = this.names.asReadonly();
  readonly error = this.failure.asReadonly();
  readonly noneReady = computed(() => this.ready()?.length === 0);

  /** `null` : personne pour qui lire. */
  async follow(read: Read | null): Promise<void> {
    this.read = read;
    this.names.set(null);
    await this.reload();
  }

  async reload(): Promise<void> {
    const turn = ++this.asked;
    this.failure.set(null);
    if (this.read === null) {
      return;
    }
    try {
      const { accounts } = await this.read();
      if (turn === this.asked) {
        this.names.set(accounts);
      }
    } catch (error) {
      if (turn === this.asked) {
        this.failure.set(httpErrorMessage(error, 'le serveur n’a pas répondu.'));
      }
    }
  }
}
