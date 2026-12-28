import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { FolieEventPublicInvitationView } from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { EntryRules } from '../shared/entry-rules/entry-rules';
import { formatMoment } from '../shared/format';
import { Gesture } from '../shared/gesture';
import { invitationHeaders, PUBLIC_API, PublicApi } from '../shared/public-api';
import { refusalOf } from '../shared/refusal';
import { TermsOfUse, TermsOfUseTick } from '../shared/terms/terms-of-use';
import { TermsOfUseBox } from '../shared/terms/terms-of-use-box/terms-of-use-box';

/**
 * **On m'invite par un lien** (`/billets/invitation#<jeton>`) : la soirée, un nom,
 * une adresse, et le billet arrive par e-mail. L'écran dit la même chose que
 * l'adresse soit neuve ou déjà servie, comme l'API. Ouvrir le lien ne prend rien.
 */
@Component({
  selector: 'app-accept-invitation-page',
  imports: [
    EntryRules,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    RouterLink,
    TermsOfUseBox,
  ],
  templateUrl: './accept-invitation-page.html',
  styleUrl: './accept-invitation-page.scss',
})
export class AcceptInvitationPage {
  private readonly api = inject(PublicApi);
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

  private readonly reading = httpResource<FolieEventPublicInvitationView>(() => {
    const token = this.token();
    return token === null
      ? undefined
      : { url: `${PUBLIC_API}/invitations`, headers: invitationHeaders(token) };
  });
  protected readonly invitation = computed(() =>
    this.reading.hasValue() ? this.reading.value() : null,
  );
  protected readonly refusal = computed(() => {
    const error = this.reading.error();
    return error === undefined ? null : refusalOf(error);
  });

  protected readonly name = signal('');
  protected readonly email = signal('');
  /** L'adresse à qui l'on vient d'écrire ; `null` tant que rien n'est parti. */
  protected readonly sentTo = signal<string | null>(null);
  protected readonly ready = computed(
    () => this.name().trim() !== '' && this.email().includes('@') && this.tick.ready(),
  );

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected reload(): void {
    this.reading.reload();
  }

  protected async submit(token: string): Promise<void> {
    if (!this.ready()) {
      return;
    }
    const email = this.email().trim();
    const payload = {
      name: this.name().trim(),
      email,
      language: 'fr' as const,
      termsVersionId: this.tick.versionId(),
    };
    if (await this.gesture.run(() => this.api.acceptInvitation(token, payload))) {
      this.sentTo.set(email);
    } else {
      this.terms.reload();
    }
  }
}
