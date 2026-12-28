import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { ClosingScreen } from './closing-screen/closing-screen';
import { Door } from './data/door';
import { OpeningScreen } from './opening-screen/opening-screen';
import { ReadyScreen } from './ready-screen/ready-screen';
import { ScanScreen } from './scan-screen/scan-screen';

/**
 * Un seul écran à la fois, choisi par l'état du téléphone : aucune adresse à
 * garder, et « retour » ne sort pas du scan.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ClosingScreen,
    FoldCalloutComponent,
    FoldLoadingStateComponent,
    OpeningScreen,
    ReadyScreen,
    ScanScreen,
  ],
  template: `
    @switch (door.phase()) {
      @case ('starting') {
        <main class="door-page"><fold-loading message="Ouverture…" /></main>
      }
      @case ('another_tab') {
        <main class="door-page">
          <h1>La porte est déjà ouverte</h1>
          <fold-callout variant="warning">
            Un autre onglet de ce téléphone tient la porte. Fermez celui-ci et gardez l’autre.
          </fold-callout>
        </main>
      }
      @case ('closed') {
        <app-opening-screen />
      }
      @case ('open') {
        @if (scanning()) {
          <app-scan-screen (paused)="scanning.set(false)" />
        } @else {
          <app-ready-screen (started)="scanning.set(true)" />
        }
      }
      @default {
        <app-closing-screen />
      }
    }
  `,
})
export class App {
  protected readonly door = inject(Door);
  /** Chaque accès commence par l'écran « prêt », un téléphone rallumé aussi : le son demande un geste. */
  protected readonly scanning = linkedSignal({
    source: this.door.phase,
    computation: () => false,
  });
}
