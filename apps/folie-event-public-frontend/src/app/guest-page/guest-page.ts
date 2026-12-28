import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import type { FolieEventGuestPageView } from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { formatMoment } from '../shared/format';
import { Gesture } from '../shared/gesture';
import { isNotFound, lastRead, readingFailure } from '../shared/table/last-read';
import { GUEST_URL, guestHeaders, TableApi } from '../shared/table/table-api';
import { AllergyAnswer } from './allergy-answer/allergy-answer';

/**
 * **La page d'un convive** (`/convive#<jeton>`), par le lien que l'acheteur lui
 * envoie. Elle montre la soirée, son nom et l'état de sa réponse, champ par
 * champ : ni tablée, ni célébration, qui pourrait être sa surprise, ni QR, ni
 * commande. Le serveur rend une page vide, la même pour tous.
 */
@Component({
  selector: 'app-guest-page',
  imports: [
    AllergyAnswer,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './guest-page.html',
  styleUrl: './guest-page.scss',
})
export class GuestPage {
  private readonly api = inject(TableApi);
  protected readonly naming = new Gesture();

  /** Faux au serveur et pendant l'hydratation : le HTML ne sait rien du jeton. */
  protected readonly inBrowser = signal(false);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  protected readonly token = computed(() => {
    const token = this.inBrowser() ? (this.fragment()?.trim() ?? '') : '';
    return token === '' ? null : token;
  });

  private readonly reading = httpResource<FolieEventGuestPageView>(() => {
    const token = this.token();
    return token === null ? undefined : { url: GUEST_URL, headers: guestHeaders(token) };
  });
  protected readonly view = lastRead(this.reading, this.token);
  protected readonly dead = computed(() => isNotFound(this.reading.error()));
  protected readonly failure = computed(() => readingFailure(this.reading.error()));

  protected readonly name = linkedSignal(() => this.view()?.name ?? '');
  protected readonly nameSaved = signal(false);
  protected readonly nameReady = computed(() => {
    const name = this.name().trim();
    return name !== '' && name !== (this.view()?.name ?? '');
  });
  protected readonly moment = formatMoment;

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected reload(): void {
    this.reading.reload();
  }

  protected async saveName(token: string): Promise<void> {
    if (!this.nameReady()) {
      return;
    }
    this.nameSaved.set(false);
    const name = this.name().trim();
    if (await this.naming.run(() => this.api.nameMyself(token, { name }))) {
      this.nameSaved.set(true);
      this.reload();
    }
  }
}
