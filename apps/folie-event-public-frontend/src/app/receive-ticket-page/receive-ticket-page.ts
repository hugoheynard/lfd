import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type { FolieEventTransferOfferView } from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { formatMoment } from '../shared/format';
import { Gesture } from '../shared/gesture';
import { accessHeaders, PUBLIC_API, PublicApi } from '../shared/public-api';
import { refusalOf } from '../shared/refusal';
import { TermsOfUse, TermsOfUseTick } from '../shared/terms/terms-of-use';
import { TermsOfUseBox } from '../shared/terms/terms-of-use-box/terms-of-use-box';

/**
 * **On me donne un billet** : la soirée, qui le donne, et un seul geste. Le
 * jeton reçu (`/billets/recevoir#<jeton>`) ouvre ensuite « mes billets ».
 * Ouvrir le lien n'accepte rien : les messageries ouvrent les liens toutes seules.
 */
@Component({
  selector: 'app-receive-ticket-page',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldLoadingStateComponent,
    TermsOfUseBox,
  ],
  templateUrl: './receive-ticket-page.html',
  styleUrl: './receive-ticket-page.scss',
})
export class ReceiveTicketPage {
  private readonly api = inject(PublicApi);
  private readonly router = inject(Router);
  protected readonly gesture = new Gesture();
  private readonly terms = inject(TermsOfUse);
  protected readonly tick = new TermsOfUseTick();
  protected readonly moment = formatMoment;

  /** Faux au serveur et pendant l'hydratation : le HTML ne sait rien du jeton. */
  protected readonly inBrowser = signal(false);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  protected readonly token = computed(() => {
    const token = this.inBrowser() ? (this.fragment()?.trim() ?? '') : '';
    return token === '' ? null : token;
  });

  private readonly reading = httpResource<FolieEventTransferOfferView>(() => {
    const token = this.token();
    return token === null
      ? undefined
      : { url: `${PUBLIC_API}/transfers/offer`, headers: accessHeaders(token) };
  });
  protected readonly offer = computed(() =>
    this.reading.hasValue() ? this.reading.value() : null,
  );
  protected readonly refusal = computed(() => {
    const error = this.reading.error();
    return error === undefined ? null : refusalOf(error);
  });

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected reload(): void {
    this.reading.reload();
  }

  protected async accept(token: string): Promise<void> {
    if (!this.tick.ready()) {
      return;
    }
    if (await this.gesture.run(() => this.api.acceptTicket(token, this.tick.versionId()))) {
      await this.openTickets(token);
    } else {
      this.terms.reload();
    }
  }

  protected async openTickets(token: string): Promise<void> {
    await this.router.navigate(['/billets'], { fragment: token });
  }
}
