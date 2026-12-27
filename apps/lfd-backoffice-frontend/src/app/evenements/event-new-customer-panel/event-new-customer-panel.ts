import { Component, computed, inject, signal } from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { prospectIssue } from '../../comptoir/nouvelle-commande-pro/prospect-panel/prospect-form';

const INTENT = 'open-event-customer';

/**
 * **Nouveau client**, depuis un événement (`les-evenements.md`, § 7). Le
 * compte s'ouvre en attente, son contact est rattaché sans e-mail ; il commande
 * une fois validé par le commercial. Le panneau se ferme en rendant son
 * identifiant.
 */
@Component({
  selector: 'app-event-new-customer-panel',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './event-new-customer-panel.html',
  styleUrl: './event-new-customer-panel.scss',
})
export class EventNewCustomerPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly companies = inject(AdminCompaniesService);
  private readonly panel = inject(FoldPanelRef<string>);
  private readonly intents = new GestureIntents();

  protected readonly enseigne = signal('');
  protected readonly firstName = signal('');
  protected readonly lastName = signal('');
  protected readonly email = signal('');
  protected readonly phone = signal('');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly issue = computed(() =>
    prospectIssue({
      enseigne: this.enseigne(),
      firstName: this.firstName(),
      lastName: this.lastName(),
      email: this.email(),
      phone: this.phone(),
    }),
  );
  protected readonly pristine = computed(
    () => this.enseigne() === '' && this.firstName() === '' && this.email() === '',
  );

  protected async submit(): Promise<void> {
    if (this.issue() !== '' || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      const opened = await this.companies.create({
        intentKey: this.intents.keyFor(INTENT),
        identity: {
          raisonSociale: '',
          enseigne: this.enseigne().trim(),
          formeJuridique: '',
          siret: '',
          siren: '',
          vatNumber: '',
        },
        contact: {
          firstName: this.firstName().trim(),
          lastName: this.lastName().trim(),
          fonction: '',
          email: this.email().trim(),
          phone: this.phone().trim(),
          role: '',
        },
        announceHolder: false,
      });
      this.intents.done(INTENT);
      this.panel.close(opened.id);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'Le client n’a pas pu être créé.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.panel.close();
  }
}
