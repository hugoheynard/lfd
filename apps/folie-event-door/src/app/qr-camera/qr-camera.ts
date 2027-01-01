import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { HeldCode } from '../device/held-code';
import { QrEngine, type QrReader } from '../device/qr-engine';
import { Words } from '../words/words';

type Stage = 'starting' | 'reading' | 'denied' | 'unavailable' | 'no_engine';

/** Entre deux images lues : le reste du temps, le téléphone se repose. */
const READ_INTERVAL_MS = 120;
const CAMERA: MediaStreamConstraints = {
  video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
};

/** La lampe n'est pas dans les types du DOM de TypeScript. */
interface TorchSet extends MediaTrackConstraintSet {
  readonly torch?: boolean;
}

/**
 * **La caméra de la porte** : s'allume à l'affichage, lit en continu, s'éteint
 * quand la page se cache et se rallume au retour. Elle continue de lire
 * pendant un verdict, pour savoir quand le billet quitte l'image.
 *
 * Carrée, ou `class="fill"` : toute la hauteur libre. L'écran peut poser sur
 * l'image des alertes (`[overTop]`) et une liste (`[overBottom]`) : elle ne
 * bouge pas quand ils paraissent.
 */
@Component({
  selector: 'app-qr-camera',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './qr-camera.html',
  styleUrl: './qr-camera.scss',
  host: { '(document:visibilitychange)': 'followPage()' },
})
export class QrCamera {
  /** Un code entré dans l'image. */
  readonly scanned = output<string>();

  protected readonly t = inject(Words).t;
  private readonly engine = inject(QrEngine);
  private readonly document = inject(DOCUMENT);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('preview');
  private readonly held = new HeldCode();
  private stream: MediaStream | null = null;
  /** Le rang de l'allumage : éteindre le périme, même en pleine attente. */
  private run = 0;

  protected readonly stage = signal<Stage>('starting');
  protected readonly torch = signal<boolean | null>(null);

  constructor() {
    afterNextRender(() => void this.start());
    inject(DestroyRef).onDestroy(() => this.release());
  }

  protected async start(): Promise<void> {
    this.release();
    const run = this.run;
    this.stage.set('starting');
    let video: HTMLVideoElement;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(CAMERA);
      if (run !== this.run) {
        stopTracks(stream);
        return;
      }
      this.stream = stream;
      video = this.video().nativeElement;
      video.srcObject = stream;
      await video.play();
    } catch (error) {
      this.fail(isRefusal(error) ? 'denied' : 'unavailable', run);
      return;
    }
    try {
      const reader = await this.engine.reader();
      if (run === this.run) {
        this.torch.set(this.hasTorch() ? false : null);
        this.stage.set('reading');
        void this.watch(video, reader, run);
      }
    } catch {
      this.fail('no_engine', run);
    }
  }

  protected async switchTorch(): Promise<void> {
    const on = this.torch() !== true;
    const torch: TorchSet = { torch: on };
    try {
      await this.track()?.applyConstraints({ advanced: [torch] });
      this.torch.set(on);
    } catch {
      this.torch.set(null);
    }
  }

  /** iOS fige la caméra d'une page cachée : l'éteindre évite une image morte au retour. */
  protected followPage(): void {
    if (this.document.hidden) {
      this.release();
    } else if (this.stream === null && this.stage() !== 'denied') {
      void this.start();
    }
  }

  private async watch(video: HTMLVideoElement, read: QrReader, run: number): Promise<void> {
    while (run === this.run) {
      const code = await read(video);
      if (run === this.run && this.held.isNew(code, performance.now()) && code !== null) {
        this.scanned.emit(code);
      }
      await new Promise((resolve) => setTimeout(resolve, READ_INTERVAL_MS));
    }
  }

  private track(): MediaStreamTrack | undefined {
    return this.stream?.getVideoTracks()[0];
  }

  private hasTorch(): boolean {
    const track = this.track();
    return (
      track !== undefined &&
      'getCapabilities' in track &&
      Reflect.get(track.getCapabilities(), 'torch') === true
    );
  }

  private fail(stage: Stage, run: number): void {
    if (run === this.run) {
      this.release();
      this.stage.set(stage);
    }
  }

  private release(): void {
    this.run += 1;
    if (this.stream !== null) {
      stopTracks(this.stream);
      this.stream = null;
    }
  }
}

function isRefusal(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotAllowedError';
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
