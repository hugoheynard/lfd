import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { Door } from '../data/door';
import { DoorFailure, type DoorFailureKind } from '../data/door-api';
import { DoorDesk } from '../data/door-desk';
import { AppVersion } from '../device/app-version';
import { DoorMenu } from '../door-menu/door-menu';
import { QrCamera } from '../qr-camera/qr-camera';
import { Words } from '../words/words';

/** **Ouvrir la porte sur ce téléphone** : lire le QR du responsable, ou taper son code. */
@Component({
  selector: 'app-opening-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DoorMenu, FoldButtonComponent, FoldCalloutComponent, FoldInputComponent, QrCamera],
  templateUrl: './opening-screen.html',
})
export class OpeningScreen {
  private readonly door = inject(Door);
  protected readonly t = inject(Words).t;
  protected readonly version = inject(AppVersion);
  protected readonly ended = inject(DoorDesk).ended;

  /** Ouverte depuis l'écran d'accueil ? Sur iPhone, Safari et l'application ne partagent rien. */
  protected readonly installed =
    inject(DOCUMENT).defaultView?.matchMedia('(display-mode: standalone)').matches ?? false;
  protected readonly reading = signal(false);
  protected readonly code = signal('');
  private readonly sending = signal(false);
  protected readonly busy = computed(() => this.sending() || this.door.arriving());
  /** Un code envoyé par « Scanner » et refusé se dit comme un code tapé. */
  private readonly refused = linkedSignal<DoorFailureKind | null>(() => {
    const kind = this.door.arrivalRefusal();
    return kind === 'other_session' ? null : kind;
  });
  protected readonly refusal = computed(() => {
    const { notFound, invalid, throttled, notNow } = this.t().open;
    switch (this.refused()) {
      case null:
        return null;
      case 'not_found':
        return notFound;
      case 'invalid':
        return invalid;
      case 'throttled':
        return throttled;
      default:
        return notNow;
    }
  });

  protected async open(code: string): Promise<void> {
    if (this.busy() || code.trim() === '') {
      return;
    }
    this.sending.set(true);
    this.refused.set(null);
    try {
      await this.door.openWith(code);
    } catch (error) {
      this.reading.set(false);
      this.refused.set(error instanceof DoorFailure ? error.kind : 'unreachable');
    } finally {
      this.sending.set(false);
    }
  }
}
