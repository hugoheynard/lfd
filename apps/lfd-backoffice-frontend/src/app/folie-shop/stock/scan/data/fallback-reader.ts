import type { BarcodeReader } from './barcode-reader';
import { nearestFirst } from './seen-code';

/**
 * Le moteur, copié de `zxing-wasm` par `angular.json` (`assets`) et servi par
 * notre domaine. Sans cette adresse, la bibliothèque le demande à un CDN.
 */
const ENGINE_PATH = 'barcode-engine/zxing_reader.wasm';

/** Un carton porte un ITF-14 : l'ITF de longueur libre lirait un bout de code pour un code. */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf_14', 'qr_code'] as const;

/** Un seul objet : la bibliothèque garde le moteur tant que le réglage est le même. */
const OVERRIDES = {
  locateFile: (): string => new URL(ENGINE_PATH, document.baseURI).href,
};

/**
 * **Le lecteur de secours** (`plan-stock.md`, § 6) : ZXing en WebAssembly, pour
 * un navigateur sans `BarcodeDetector`. L'objet global n'est pas modifié.
 *
 * Chargé, le moteur reste en mémoire jusqu'au rechargement de la page : la
 * caméra se rallume sans réseau.
 *
 * @throws si le moteur ne se charge pas ; un nouvel appel le redemande.
 */
export async function fallbackReader(): Promise<BarcodeReader> {
  const { BarcodeDetector, prepareZXingModule, purgeZXingModule } =
    await import('barcode-detector/ponyfill');
  try {
    await prepareZXingModule({ overrides: OVERRIDES, fireImmediately: true });
  } catch (error) {
    // La bibliothèque garde aussi un échec : sans purge, réessayer échouerait toujours.
    purgeZXingModule();
    throw error;
  }
  const detector = new BarcodeDetector({ formats: [...FORMATS] });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const { x, y, width, height } = shownArea(video);
    if (context === null || width === 0 || height === 0) {
      return [];
    }
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, x, y, width, height, 0, 0, width, height);
    try {
      const codes = await detector.detect(context.getImageData(0, 0, width, height));
      return nearestFirst(codes, width, height);
    } catch {
      return [];
    }
  };
}

/**
 * La part de l'image que l'écran montre (`object-fit: cover`, centrée), à pleine
 * résolution : un code hors du cadre ne se compte pas, et ne coûte rien à lire.
 */
export function shownArea({
  videoWidth,
  videoHeight,
  clientWidth,
  clientHeight,
}: Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight' | 'clientWidth' | 'clientHeight'>): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  if (videoWidth === 0 || videoHeight === 0 || clientWidth === 0 || clientHeight === 0) {
    return { x: 0, y: 0, width: videoWidth, height: videoHeight };
  }
  const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
  const width = Math.min(videoWidth, Math.round(clientWidth / scale));
  const height = Math.min(videoHeight, Math.round(clientHeight / scale));
  return {
    x: Math.round((videoWidth - width) / 2),
    y: Math.round((videoHeight - height) / 2),
    width,
    height,
  };
}
