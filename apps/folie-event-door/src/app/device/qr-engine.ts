import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';

/** Le moteur, copié de `zxing-wasm` par `angular.json` ; sans cette adresse, la bibliothèque le demande à un CDN. */
const ENGINE_PATH = 'barcode-engine/zxing_reader.wasm';
/** L'image lue, en pixels : assez pour un QR tenu à bout de bras, léger pour toute une nuit. */
const READ_SIZE = 720;

/** Le texte du QR visible au centre de l'image ; `null` : aucun. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

/**
 * **Lire un QR dans l'image de la caméra** : ZXing en WebAssembly, servi par
 * nous et gardé hors réseau. Le même sur tous les téléphones : le
 * `BarcodeDetector` du navigateur peut demander un téléchargement le soir même.
 */
@Injectable({ providedIn: 'root' })
export class QrEngine {
  private readonly document = inject(DOCUMENT);
  private loading: Promise<QrReader> | null = null;

  /** Une fois chargé, le moteur reste en mémoire. @throws s'il ne se charge pas. */
  reader(): Promise<QrReader> {
    this.loading ??= this.load().catch((error: unknown) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }

  private async load(): Promise<QrReader> {
    const { BarcodeDetector, prepareZXingModule, purgeZXingModule } =
      await import('barcode-detector/ponyfill');
    const locateFile = () => new URL(ENGINE_PATH, this.document.baseURI).href;
    try {
      await prepareZXingModule({ overrides: { locateFile }, fireImmediately: true });
    } catch (error) {
      // La bibliothèque garde aussi un échec : sans purge, réessayer échouerait toujours.
      purgeZXingModule();
      throw error;
    }
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    const canvas = this.document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    return async (video) => {
      const side = Math.min(video.videoWidth, video.videoHeight);
      if (context === null || side === 0) {
        return null;
      }
      const size = Math.min(side, READ_SIZE);
      canvas.width = size;
      canvas.height = size;
      const x = (video.videoWidth - side) / 2;
      const y = (video.videoHeight - side) / 2;
      context.drawImage(video, x, y, side, side, 0, 0, size, size);
      try {
        const [code] = await detector.detect(context.getImageData(0, 0, size, size));
        return code?.rawValue ?? null;
      } catch {
        return null;
      }
    };
  }
}
