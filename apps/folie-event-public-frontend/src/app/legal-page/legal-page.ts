import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import type { FolieEventLegalVersionView } from '@lfd/folie-event-contracts';
import { FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { formatMoment } from '../shared/format';
import { PUBLIC_API } from '../shared/public-api';

/** Un texte du site, tel que l'API le nomme. */
export type SiteText = 'terms_of_use' | 'privacy' | 'legal_notice';

/**
 * **Un texte légal** : celui du site en vigueur, ou une version précise, celle qu'un acheteur
 * a acceptée. Une version remplacée le dit, et se lit toujours.
 */
@Component({
  selector: 'app-legal-page',
  imports: [FoldCalloutComponent, FoldLoadingStateComponent],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  private readonly title = inject(Title);

  /** `:versionId` de l'adresse. */
  readonly versionId = input<string>();
  /** Posé par la route, pour un texte du site. */
  readonly kind = input<SiteText>();

  /** Lu dans le navigateur, comme les prix : le HTML gardé n'en a pas besoin. */
  private readonly inBrowser = signal(false);
  protected readonly text = httpResource<FolieEventLegalVersionView>(() => {
    if (!this.inBrowser()) {
      return undefined;
    }
    const versionId = this.versionId();
    return versionId === undefined
      ? `${PUBLIC_API}/legal/site/${this.kind() ?? ''}`
      : `${PUBLIC_API}/legal/published/${encodeURIComponent(versionId)}`;
  });
  protected readonly read = computed(() => (this.text.hasValue() ? this.text.value() : null));
  protected readonly failed = computed(() => this.text.status() === 'error');
  protected readonly missing = computed(() => this.text.statusCode() === 404);
  protected readonly since = computed(() => {
    const read = this.read();
    return read === null
      ? ''
      : `Version ${read.number}, publiée le ${formatMoment(read.publishedAt)}`;
  });

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
    effect(() => {
      const read = this.read();
      if (read !== null) {
        this.title.setTitle(`${read.title.fr} — Folie Events`);
      }
    });
  }
}
