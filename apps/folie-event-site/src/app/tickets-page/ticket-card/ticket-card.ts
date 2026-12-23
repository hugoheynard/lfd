import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { FolieEventPublicTicketView } from '@lfd/folie-event-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldInlineConfirmComponent,
} from 'fold-ng';

import { formatHour, formatMoment, formatPrice } from '../../shared/format';
import { Gesture } from '../../shared/gesture';
import { PublicApi } from '../../shared/public-api';
import { QrCode } from '../../shared/qr-code/qr-code';

const MENTIONS = { free: 'Gratuit', invitation: 'Invitation', paid: null } as const;

/**
 * Un billet : son QR, et le geste qu'il permet. Un billet gratuit ou offert se
 * rend, et sa place revient à la vente. Un billet payé se rembourse sur demande :
 * il reste valable tant que l'équipe n'a pas répondu.
 */
@Component({
  selector: 'app-ticket-card',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldInlineConfirmComponent,
    QrCode,
  ],
  templateUrl: './ticket-card.html',
  styleUrl: './ticket-card.scss',
})
export class TicketCard {
  private readonly api = inject(PublicApi);
  protected readonly gesture = new Gesture();

  readonly ticket = input.required<FolieEventPublicTicketView>();
  readonly token = input.required<string>();
  /** Le billet a changé : la liste se relit. */
  readonly changed = output();

  protected readonly refundAsked = signal(false);

  protected readonly price = computed(() => {
    const { mention, priceCents } = this.ticket();
    return MENTIONS[mention] ?? formatPrice(priceCents);
  });

  /** Avant la soirée seulement : l'API le refuse ensuite, inutile de le proposer. */
  protected readonly open = computed(() => {
    const { state, startsAt } = this.ticket();
    return state === 'valid' && new Date(startsAt).getTime() > Date.now();
  });

  protected readonly moment = formatMoment;
  protected readonly hour = formatHour;

  protected async giveBack(): Promise<void> {
    if (await this.gesture.run(() => this.api.returnTicket(this.token(), this.ticket().id))) {
      this.changed.emit();
    }
  }

  protected async askRefund(): Promise<void> {
    if (await this.gesture.run(() => this.api.askRefund(this.token(), this.ticket().id))) {
      this.refundAsked.set(true);
    }
  }
}
