import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { FolieEventPublicTicketView } from '@lfd/folie-event-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldTicketComponent,
} from 'fold-ng';

import { formatDay, formatHour, formatPoster, formatPrice } from '../../shared/format';
import { Gesture } from '../../shared/gesture';
import { PublicApi } from '../../shared/public-api';
import { GiveTicket } from '../give-ticket/give-ticket';
import { SellTicket } from '../sell-ticket/sell-ticket';
import { QrCode } from '../../shared/qr-code/qr-code';

/** Un billet qui n'entre plus perd sa couleur d'affiche : on ne le tend pas à la porte. */
const DEAD_COVER = '#c9d8e9';

const MENTIONS = { free: 'Gratuit', invitation: 'Invitation', paid: null } as const;

/**
 * Un billet : son QR, et le geste qu'il permet. Un billet gratuit ou offert se
 * rend, et sa place revient à la vente. Un billet payé se rembourse sur demande :
 * il reste valable tant que l'équipe n'a pas répondu. Donné, il n'est plus à moi :
 * reste le remboursement, si la soirée est reportée depuis et que je l'ai payé.
 */
@Component({
  selector: 'app-ticket-card',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldTicketComponent,
    GiveTicket,
    QrCode,
    SellTicket,
  ],
  templateUrl: './ticket-card.html',
  styleUrl: './ticket-card.scss',
})
export class TicketCard {
  private readonly api = inject(PublicApi);
  protected readonly gesture = new Gesture();

  readonly ticket = input.required<FolieEventPublicTicketView>();
  readonly token = input.required<string>();
  /** On me l'a donné : son argent est à qui l'a payé. */
  readonly received = input(false);
  /** La couleur de l'affiche ; `null` : celle du site. */
  readonly color = input<string | null>(null);
  /** Le billet a changé : la liste se relit. */
  readonly changed = output();

  protected readonly refundAsked = signal(false);

  protected readonly given = computed(() => {
    const transfer = this.ticket().transfer;
    return transfer?.state === 'given' ? transfer : null;
  });

  /** En vente : il se retire d'abord, avant d'en demander l'argent. */
  protected readonly listed = computed(() => this.ticket().resale?.state === 'listed');

  protected readonly sold = computed(() => {
    const resale = this.ticket().resale;
    return resale?.state === 'sold' ? resale : null;
  });
  /** À vendre, ou en vente ; vendu, le billet n'a plus de geste. */
  protected readonly resale = computed(() => {
    const resale = this.ticket().resale;
    return resale?.state === 'sold' ? null : resale;
  });

  protected readonly cover = computed(() =>
    this.ticket().state === 'cancelled' || this.given() !== null || this.sold() !== null
      ? DEAD_COVER
      : (this.color() ?? undefined),
  );

  protected readonly price = computed(() => {
    const { mention, priceCents } = this.ticket();
    return MENTIONS[mention] ?? formatPrice(priceCents);
  });

  /** Avant la soirée seulement : l'API le refuse ensuite, inutile de le proposer. */
  protected readonly open = computed(() => {
    const { state, startsAt } = this.ticket();
    return state === 'valid' && new Date(startsAt).getTime() > Date.now();
  });

  protected readonly money = formatPrice;
  protected readonly poster = formatPoster;
  protected readonly hour = formatHour;
  protected readonly day = formatDay;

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
