import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { CameraLease } from '../../../../livraison/camera-lease';
import { type BarcodeReader, barcodeReader } from '../data/barcode-reader';

type Stage = 'unsupported' | 'off' | 'starting' | 'scanning' | 'denied';

const READ_INTERVAL_MS = 200;
/** Le même code doit quitter l'image ce temps-là pour être une seconde pièce. */
const SAME_CODE_GONE_MS = 1_000;

/**
 * **Lire un code-barres par la caméra** (`plan-stock.md`, § 6), quand le
 * navigateur sait le faire ; sinon l'écran le dit, et la douchette ou le
 * clavier restent. La caméra ne s'allume que sur un geste.
 *
 * Un code tenu devant la caméra ne compte qu'une fois : pour une seconde pièce
 * du même article, on éloigne puis on représente le code.
 */
@Component({
  selector: 'app-scan-camera',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent],
  templateUrl: './scan-camera.html',
  styleUrl: './scan-camera.scss',
})
export class ScanCamera {
  /** Le code lu, tel quel. */
  readonly scanned = output<string>();

  private readonly lease = inject(CameraLease);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('preview');
  private readonly token = Symbol('scan-camera');
  private reader: BarcodeReader | null = null;
  private stream: MediaStream | null = null;
  private last: { readonly code: string; readonly seenAt: number } | null = null;

  /** `null` : on ne sait pas encore ce que ce navigateur sait lire. */
  readonly stage = signal<Stage | null>(null);

  constructor() {
    void barcodeReader().then((reader) => {
      this.reader = reader;
      this.stage.set(reader === null ? 'unsupported' : 'off');
    });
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
    const reader = this.reader;
    if (reader === null) {
      return;
    }
    this.lease.claim(this.token);
    this.stage.set('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      const video = this.video()?.nativeElement;
      if (this.lease.holder() !== this.token) {
        // Éteinte, ou quittée, pendant la demande d'autorisation.
        stopTracks(stream);
        return;
      }
      this.stream = stream;
      if (video === undefined) {
        this.stop();
        return;
      }
      video.srcObject = stream;
      await video.play();
      this.stage.set('scanning');
      void this.watch(video, reader);
    } catch {
      this.release();
      this.stage.set('denied');
    }
  }

  stop(): void {
    this.release();
    this.stage.set('off');
  }

  private release(): void {
    if (this.stream !== null) {
      stopTracks(this.stream);
      this.stream = null;
    }
    this.lease.release(this.token);
  }

  private async watch(video: HTMLVideoElement, read: BarcodeReader): Promise<void> {
    const stream = this.stream;
    while (stream !== null && this.stream === stream) {
      const code = await read(video);
      if (code !== null && this.stream === stream && this.isNewPiece(code)) {
        this.scanned.emit(code);
      }
      await new Promise((resolve) => setTimeout(resolve, READ_INTERVAL_MS));
    }
  }

  private isNewPiece(code: string): boolean {
    const now = performance.now();
    const held =
      this.last !== null && this.last.code === code && now - this.last.seenAt < SAME_CODE_GONE_MS;
    this.last = { code, seenAt: now };
    return !held;
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
