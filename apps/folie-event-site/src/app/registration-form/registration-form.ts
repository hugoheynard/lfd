import { Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { Gesture } from '../shared/gesture';
import { PublicApi } from '../shared/public-api';
import { RequestIds } from '../shared/request-ids';
import { TermsOfUse, TermsOfUseTick } from '../shared/terms/terms-of-use';
import { TermsOfUseBox } from '../shared/terms/terms-of-use-box/terms-of-use-box';

/** Des places gratuites choisies sur la page, à une séance. */
export interface ChosenSeats {
  readonly sessionId: string;
  readonly lines: readonly { readonly ticketTypeId: string; readonly count: number }[];
  /** Des billets que d'autres clients revendent ; absent : aucun. */
  readonly resales?: readonly { readonly ticketTypeId: string; readonly count: number }[];
}

/**
 * **S'inscrire à une soirée gratuite** : un nom, une adresse, et les billets
 * partent par e-mail. L'écran dit la même chose que l'adresse soit neuve ou
 * déjà inscrite, comme l'API : personne ne doit pouvoir savoir qui va où.
 */
@Component({
  selector: 'app-registration-form',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    RouterLink,
    TermsOfUseBox,
  ],
  templateUrl: './registration-form.html',
  styleUrl: './registration-form.scss',
})
export class RegistrationForm {
  private readonly api = inject(PublicApi);
  private readonly requests = new RequestIds();
  protected readonly gesture = new Gesture();
  private readonly terms = inject(TermsOfUse);
  protected readonly tick = new TermsOfUseTick();

  readonly slug = input.required<string>();
  readonly seats = input.required<ChosenSeats>();
  /** L'inscription est partie : les places affichées ont changé. */
  readonly registered = output();

  protected readonly name = signal('');
  protected readonly email = signal('');
  /** L'adresse à qui l'on vient d'écrire ; `null` tant que rien n'est parti. */
  protected readonly sentTo = signal<string | null>(null);

  protected readonly count = computed(() =>
    this.seats().lines.reduce((total, line) => total + line.count, 0),
  );
  protected readonly ready = computed(
    () =>
      this.count() > 0 &&
      this.name().trim() !== '' &&
      this.email().includes('@') &&
      this.tick.ready(),
  );

  protected async submit(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    const content = {
      ...this.seats(),
      name: this.name().trim(),
      email: this.email().trim(),
      language: 'fr' as const,
    };
    const requestId = this.requests.idFor(content);
    if (
      await this.gesture.run(() =>
        this.api.register(this.slug(), {
          ...content,
          requestId,
          termsVersionId: this.tick.versionId(),
        }),
      )
    ) {
      this.requests.forget();
      this.sentTo.set(content.email);
      this.registered.emit();
    } else {
      this.terms.reload();
    }
  }
}
