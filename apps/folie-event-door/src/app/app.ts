import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { ClosingScreen } from './closing-screen/closing-screen';
import { Door } from './data/door';
import { DoorDesk } from './data/door-desk';
import { PhonePreferences } from './device/phone-preferences';
import { OpeningScreen } from './opening-screen/opening-screen';
import { ReadyScreen } from './ready-screen/ready-screen';
import { ScanScreen } from './scan-screen/scan-screen';
import { Words } from './words/words';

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
        <main class="door-page"><fold-loading [message]="t().opening" /></main>
      }
      @case ('another_tab') {
        <main class="door-page">
          <h1>{{ t().anotherTab.title }}</h1>
          <fold-callout variant="warning">
            {{ t().anotherTab.text }}
          </fold-callout>
        </main>
      }
      @case ('closed') {
        @if (desk.recap() !== null) {
          <app-closing-screen />
        } @else {
          <app-opening-screen />
        }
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
  protected readonly desk = inject(DoorDesk);
  protected readonly t = inject(Words).t;
  /** Chaque accès commence par l'écran « prêt », un téléphone rallumé aussi : le son demande un geste. */
  protected readonly scanning = linkedSignal({
    source: this.door.phase,
    computation: () => false,
  });

  constructor() {
    // Le thème et la langue se posent dès l'ouverture, avant tout écran qui les règle.
    inject(PhonePreferences);
  }
}
