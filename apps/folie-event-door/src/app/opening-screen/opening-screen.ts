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
import { QrCamera } from '../qr-camera/qr-camera';

const NOT_NOW = 'Le service ne répond pas. Vérifiez le réseau de ce téléphone, puis réessayez.';
const REFUSALS: Readonly<Partial<Record<DoorFailureKind, string>>> = {
  not_found:
    'Ce code n’ouvre rien : il a déjà servi, il a expiré, ou ce n’est pas un code d’ouverture. Demandez-en un nouveau au responsable.',
  invalid: 'Ce code n’ouvre rien. Demandez-en un nouveau au responsable.',
  throttled: 'Trop d’essais à la suite. Patientez une minute, puis réessayez.',
};

/** **Ouvrir la porte sur ce téléphone** : lire le QR du responsable, ou taper son code. */
@Component({
  selector: 'app-opening-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent, QrCamera],
  templateUrl: './opening-screen.html',
})
export class OpeningScreen {
  private readonly door = inject(Door);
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
  protected readonly refusal = linkedSignal<string | null>(() => {
    const kind = this.door.arrivalRefusal();
    return kind === null || kind === 'other_session' ? null : (REFUSALS[kind] ?? NOT_NOW);
  });

  protected async open(code: string): Promise<void> {
    if (this.busy() || code.trim() === '') {
      return;
    }
    this.sending.set(true);
    this.refusal.set(null);
    try {
      await this.door.openWith(code);
    } catch (error) {
      this.reading.set(false);
      this.refusal.set((error instanceof DoorFailure ? REFUSALS[error.kind] : null) ?? NOT_NOW);
    } finally {
      this.sending.set(false);
    }
  }
}
