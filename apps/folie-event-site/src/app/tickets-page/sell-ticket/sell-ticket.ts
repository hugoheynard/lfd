import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { FolieEventPublicResaleView } from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { centsOf, formatMoment, formatPrice } from '../../shared/format';
import { Gesture } from '../../shared/gesture';
import { PublicApi } from '../../shared/public-api';
import { TermsOfUse, TermsOfUseTick } from '../../shared/terms/terms-of-use';
import { TermsOfUseBox } from '../../shared/terms/terms-of-use-box/terms-of-use-box';

/** À vendre, ou en vente. */
export type OpenResale = Exclude<FolieEventPublicResaleView, { readonly state: 'sold' }>;

/**
 * **Mettre ce billet en vente** : ce que je recevrai se lit avant de le faire.
 * Le billet reste à moi, QR compris, tant que personne ne l'a acheté ; d'ici là
 * je peux le retirer.
 */
@Component({
  selector: 'app-sell-ticket',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent, TermsOfUseBox],
  templateUrl: './sell-ticket.html',
  styleUrl: './sell-ticket.scss',
})
export class SellTicket {
  private readonly api = inject(PublicApi);
  protected readonly gesture = new Gesture();
  private readonly termsOfUse = inject(TermsOfUse);
  protected readonly tick = new TermsOfUseTick();

  readonly ticketId = input.required<string>();
  readonly resale = input.required<OpenResale>();
  readonly token = input.required<string>();
  readonly changed = output();

  protected readonly deciding = signal(false);
  protected readonly euros = signal('');
  protected readonly terms = computed(() => this.resale().terms);

  /** Le prix que je demande ; `null` : l'organisateur le fixe, ou je n'ai rien écrit. */
  protected readonly askedCents = computed(() =>
    this.terms().price === 'seller' ? centsOf(this.euros()) : null,
  );
  /** Ce que je recevrais : le serveur le dit, sauf pour un prix que je suis en train d'écrire. */
  protected readonly receivesCents = computed(() => {
    const { receivesCents, feeCents } = this.terms();
    const asked = this.askedCents();
    return asked === null ? receivesCents : Math.max(0, asked - feeCents);
  });
  protected readonly ready = computed(() => {
    const { price, paidCents, feeCents } = this.terms();
    const asked = this.askedCents();
    const priced = price !== 'seller' || (asked !== null && asked > feeCents && asked <= paidCents);
    return priced && this.tick.ready();
  });

  protected readonly money = formatPrice;
  protected readonly moment = formatMoment;

  protected async sell(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    const asked = this.askedCents();
    if (
      await this.gesture.run(() =>
        this.api.sellTicket(this.token(), this.ticketId(), {
          askedCents: asked,
          termsVersionId: this.tick.versionId(),
        }),
      )
    ) {
      this.deciding.set(false);
      this.changed.emit();
    } else {
      this.termsOfUse.reload();
    }
  }

  protected async withdraw(): Promise<void> {
    if (await this.gesture.run(() => this.api.withdrawTicket(this.token(), this.ticketId()))) {
      this.changed.emit();
    }
  }
}
