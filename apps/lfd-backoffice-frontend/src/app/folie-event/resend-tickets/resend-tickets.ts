import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FolieEventGuestView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldInlineConfirmComponent } from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { counted } from '../data/refund-labels';
import { TicketingService } from '../data/ticketing.service';

/**
 * **Renvoyer ses billets à une personne**, à l'adresse de son inscription ou de
 * sa commande. Seuls les billets encore valides repartent ; sans aucun, ou pour
 * un billet offert, que l'API ne renvoie pas, rien ne s'affiche. L'adresse se lit
 * avant de confirmer : un e-mail parti est parti.
 */
@Component({
  selector: 'app-fe-resend-tickets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInlineConfirmComponent],
  templateUrl: './resend-tickets.html',
  styleUrl: './resend-tickets.scss',
})
export class ResendTickets {
  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly guest = input.required<FolieEventGuestView>();

  protected readonly validCount = computed(() => {
    const { kind, tickets } = this.guest();
    return kind === 'offer' ? 0 : tickets.filter(({ state }) => state === 'valid').length;
  });
  protected readonly question = computed(
    () => `Renvoyer ${counted(this.validCount(), 'billet')} à ${this.guest().email} ?`,
  );

  async resend(): Promise<void> {
    const { kind, id, email } = this.guest();
    if (kind === 'offer') {
      return;
    }
    const done = await this.gesture.run('Les billets n’ont pas pu être renvoyés : réessayez.', () =>
      sentOnce(this.intents, `${kind}:${id}`, (key) => this.api.resendTickets(kind, id, key)),
    );
    if (done) {
      this.notify.success(`Renvoi demandé pour ${email}.`);
    }
  }
}
