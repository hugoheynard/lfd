import { InjectionToken } from '@angular/core';

import { nearestFirst, type SeenCode } from './seen-code';

/** Lit l'image courante d'une vidéo : les codes visibles, le plus proche du centre d'abord. */
export type BarcodeReader = (video: HTMLVideoElement) => Promise<readonly SeenCode[]>;

/** Charge le lecteur de secours. Un jeton, pour que les specs le remplacent. */
export const FALLBACK_READER = new InjectionToken<() => Promise<BarcodeReader>>('FALLBACK_READER', {
  providedIn: 'root',
  factory: () => async () => (await import('./fallback-reader')).fallbackReader(),
});

/** Ce que porte une pièce ou un carton : un GTIN, une étiquette interne, un code d'expédition. */
const WANTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf', 'qr_code'] as const;
/** Sans lui, l'API du navigateur ne lirait pas une étiquette de vêtement. */
const REQUIRED_FORMAT = 'ean_13';

/** La part de l'API qu'on appelle : elle n'est pas dans les types du DOM de TypeScript. */
interface DetectedCode {
  readonly rawValue: string;
  readonly format: string;
  readonly boundingBox: DOMRectReadOnly;
}
interface Detector {
  detect(source: CanvasImageSource): Promise<readonly DetectedCode[]>;
}
interface DetectorClass {
  new (options: { readonly formats: readonly string[] }): Detector;
  getSupportedFormats(): Promise<readonly string[]>;
}

function isDetectorClass(value: unknown): value is DetectorClass {
  return typeof value === 'function' && 'getSupportedFormats' in value;
}

/**
 * **Le lecteur de codes-barres de cet appareil** (`plan-stock.md`, § 6) : l'API
 * `BarcodeDetector` du navigateur quand elle lit les GTIN, sinon un moteur servi
 * par nous (`fallback-reader.ts`), téléchargé à cet instant seulement. Safari,
 * donc tout iPhone, prend le second chemin.
 *
 * À appeler une fois la caméra ouverte : refusée, rien ne se télécharge.
 *
 * @throws si le moteur ne se charge pas (pas de réseau). Un nouvel appel redemande
 *         le `.wasm`, mais pas le code qui l'entoure : le navigateur retient l'échec
 *         d'un `import()` jusqu'au rechargement de la page.
 */
export async function barcodeReader(
  fallback: () => Promise<BarcodeReader>,
): Promise<BarcodeReader> {
  return (await nativeReader()) ?? fallback();
}

async function nativeReader(): Promise<BarcodeReader | null> {
  const found: unknown = Reflect.get(globalThis, 'BarcodeDetector');
  if (!isDetectorClass(found)) {
    return null;
  }
  const supported = await found.getSupportedFormats().catch((): readonly string[] => []);
  if (!supported.includes(REQUIRED_FORMAT)) {
    return null;
  }
  const detector = new found({
    formats: WANTED_FORMATS.filter((format) => supported.includes(format)),
  });
  return async (video) => {
    try {
      const codes = await detector.detect(video);
      return nearestFirst(codes, video.videoWidth, video.videoHeight);
    } catch {
      // Une image pas encore prête lève : le tour suivant réessaie.
      return [];
    }
  };
}
