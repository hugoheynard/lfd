import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  FoldNavLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { NextDayTab } from '../next-day-tab/next-day-tab';

export type SyntheseTab = 'next-day';

/**
 * **Commercial › Synthèse du jour** : les métriques que le mail du soir
 * reprendra. Un onglet par horizon ; J+1 d'abord, le lendemain qu'on prépare.
 */
@Component({
  selector: 'app-synthese-page',
  imports: [FoldNavLayoutComponent, FoldTabPanelComponent, FoldTabsComponent, NextDayTab],
  templateUrl: './synthese-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SynthesePage {
  protected readonly tabs: readonly FoldTabItem<SyntheseTab>[] = [
    { key: 'next-day', label: 'J+1' },
  ];
  protected readonly tab = signal<SyntheseTab>('next-day');
}
