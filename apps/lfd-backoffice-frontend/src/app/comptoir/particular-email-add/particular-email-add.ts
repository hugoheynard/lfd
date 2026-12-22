import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { CounterParticularsService } from '../counter-particulars.service';

/** Le sujet de l'intention : une adresse par fiche. */
const ADD_INTENT = 'add-email';

/**
 * **« Ajouter l'e-mail »** à une fiche ouverte au comptoir sans adresse
 * (`commande-particulier-reglee-en-boutique.md`, § 8.5). Une adresse posée ne se
 * remplace pas par ce geste ; un refus (adresse déjà celle d'une autre fiche,
 * fiche qui en a déjà une) s'affiche avec la phrase du serveur.
 *
 * Le serveur ne rend rien : la fiche est relue par l'adresse saisie, pour
 * montrer l'adresse masquée comme partout ailleurs.
 */
@Component({
  selector: 'app-particular-email-add',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  templateUrl: './particular-email-add.html',
  styleUrl: './particular-email-add.scss',
})
export class ParticularEmailAdd {
  private readonly api = inject(CounterParticularsService);
  private readonly intents = new GestureIntents();

  readonly person = input.required<CounterParticularCard>();
  /** La fiche relue, avec son adresse. */
  readonly added = output<CounterParticularCard>();

  protected readonly open = signal(false);
  protected readonly email = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canSave = computed(() => this.email().trim() !== '' && !this.saving());

  protected toggle(open: boolean): void {
    this.open.set(open);
    this.error.set(null);
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const person = this.person();
    const email = this.email().trim();
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.addEmail(person.id, email, this.intents.keyFor(ADD_INTENT));
      this.intents.done(ADD_INTENT);
      const found = await this.reread(email);
      this.open.set(false);
      this.email.set('');
      this.added.emit(found ?? { ...person, hasEmail: true });
    } catch (error: unknown) {
      this.error.set(httpErrorMessage(error, 'L’e-mail n’a pas pu être ajouté. Réessayez.'));
    } finally {
      this.saving.set(false);
    }
  }

  /** La fiche relue ; `undefined` si la recherche échoue — l'adresse est posée quand même. */
  private async reread(email: string): Promise<CounterParticularCard | undefined> {
    try {
      const cards = await this.api.search(email);
      return cards.find((card) => card.id === this.person().id);
    } catch {
      return undefined;
    }
  }
}
