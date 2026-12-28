import { afterNextRender, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FoldCalloutComponent, FoldCardComponent, FoldLoadingStateComponent } from 'fold-ng';

import { ShareText } from '../shared/share-text/share-text';
import { InvitedCode, readCode, spellCode } from '../shared/table/invited-code';

/**
 * **L'invitation d'un ami** (`/invitation#<code>`). Elle montre le code et
 * explique quoi en faire ; rien ne part vers l'API, qui demande d'abord des
 * billets. Le code préremplit « Rejoindre des amis » dans ce même onglet.
 */
@Component({
  selector: 'app-invitation-page',
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldLoadingStateComponent,
    RouterLink,
    ShareText,
  ],
  templateUrl: './invitation-page.html',
  styleUrl: './invitation-page.scss',
})
export class InvitationPage {
  private readonly invited = inject(InvitedCode);
  /** Faux au serveur et pendant l'hydratation : le HTML ne sait rien du code. */
  protected readonly inBrowser = signal(false);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });

  private readonly code = computed(() =>
    this.inBrowser() ? readCode(this.fragment() ?? '') : null,
  );
  protected readonly spelled = computed(() => {
    const code = this.code();
    return code === null ? null : spellCode(code);
  });

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
    effect(() => {
      const code = this.code();
      if (code !== null) {
        this.invited.keep(code);
      }
    });
  }
}
