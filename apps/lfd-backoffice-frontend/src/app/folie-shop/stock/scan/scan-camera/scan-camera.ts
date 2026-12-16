import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { cameraAvailable } from '../../../../handover-shop/scan-dialog/frame-decoder';
import { CameraLease } from '../../../../livraison/camera-lease';
import { type BarcodeReader, barcodeReader, FALLBACK_READER } from '../data/barcode-reader';
import { PieceGuard } from '../data/piece-guard';

type Stage =
  | 'unsupported'
  | 'off'
  | 'starting'
  | 'scanning'
  /** La personne, ou un réglage, a refusé la caméra. */
  | 'denied'
  /** Pas de caméra, ou une autre application la tient. */
  | 'unavailable'
  /** Le moteur de lecture ne s'est pas chargé. */
  | 'no-reader';

/** Entre deux images lues, une fois la précédente finie : le reste du temps, le processeur se repose. */
const READ_INTERVAL_MS = 200;

/**
 * La caméra arrière, en 1080p : un EAN-13 tenu à 15 cm y occupe deux à trois
 * pixels par barre fine ; à la résolution par défaut (640 × 480), un seul.
 */
const CAMERA: MediaStreamConstraints = {
  video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
};

/**
 * **Lire un code-barres ou un QR par la caméra** (`plan-stock.md`, § 6). Elle ne
 * s'allume que sur un geste, et s'éteint à la fermeture comme au passage de la
 * page en arrière-plan. Sans caméra, la douchette ou le clavier restent.
 *
 * L'ordre compte : la caméra d'abord, au plus près du geste (Safari), le moteur
 * de lecture ensuite.
 */
@Component({
  selector: 'app-scan-camera',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent],
  templateUrl: './scan-camera.html',
  styleUrl: './scan-camera.scss',
  host: { '(document:visibilitychange)': 'stopWhenHidden()' },
})
export class ScanCamera {
  /** Le code lu, tel quel. */
  readonly scanned = output<string>();

  private readonly lease = inject(CameraLease);
  private readonly fallback = inject(FALLBACK_READER);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('preview');
  private readonly token = Symbol('scan-camera');
  private readonly guard = new PieceGuard();
  private stream: MediaStream | null = null;
  /** Le rang de l'allumage en cours : éteindre le périme, même en pleine attente. */
  private run = 0;

  readonly stage = signal<Stage>(cameraAvailable() ? 'off' : 'unsupported');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.release());
    // Un autre lecteur de la page s'est allumé : celui-ci s'éteint.
    effect(() => {
      const holder = this.lease.holder();
      const stage = this.stage();
      if (holder !== this.token && (stage === 'starting' || stage === 'scanning')) {
        this.stop();
      }
    });
  }

  async start(): Promise<void> {
    this.release();
    const run = this.run;
    this.lease.claim(this.token);
    this.stage.set('starting');
    const video = await this.open(run);
    if (video === null) {
      return;
    }
    try {
      const reader = await barcodeReader(this.fallback);
      if (run === this.run) {
        this.stage.set('scanning');
        void this.watch(video, reader, run);
      }
    } catch {
      this.fail('no-reader', run);
    }
  }

  stop(): void {
    this.release();
    this.stage.set('off');
  }

  /** iOS fige la caméra d'une page en arrière-plan : l'éteindre évite une image morte au retour. */
  protected stopWhenHidden(): void {
    if (this.document.hidden && this.stream !== null) {
      this.stop();
    }
  }

  /** Ouvre la caméra dans l'image ; `null` si elle a été refusée, ou éteinte entre-temps. */
  private async open(run: number): Promise<HTMLVideoElement | null> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(CAMERA);
      if (run !== this.run) {
        stopTracks(stream);
        return null;
      }
      this.stream = stream;
      // Déjà autorisée, la caméra peut s'ouvrir avant que l'image soit dessinée.
      const video = this.video()?.nativeElement ?? (await this.drawn());
      if (run !== this.run) {
        return null;
      }
      if (video === undefined || this.document.hidden || this.lease.holder() !== this.token) {
        this.stop();
        return null;
      }
      video.srcObject = stream;
      await video.play();
      return run === this.run ? video : null;
    } catch (error) {
      this.fail(isRefusal(error) ? 'denied' : 'unavailable', run);
      return null;
    }
  }

  private drawn(): Promise<HTMLVideoElement | undefined> {
    return new Promise((resolve) => {
      afterNextRender(() => resolve(this.video()?.nativeElement), { injector: this.injector });
    });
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
    this.lease.release(this.token);
  }

  /** Une image à la fois : la suivante attend la fin de la lecture. */
  private async watch(video: HTMLVideoElement, read: BarcodeReader, run: number): Promise<void> {
    while (run === this.run) {
      const codes = await read(video);
      const code = run === this.run ? this.guard.next(codes, performance.now()) : null;
      if (code !== null) {
        this.scanned.emit(code);
      }
      await new Promise((resolve) => setTimeout(resolve, READ_INTERVAL_MS));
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
