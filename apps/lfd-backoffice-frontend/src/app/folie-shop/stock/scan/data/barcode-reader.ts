/** Lit l'image courante d'une vidéo : le contenu d'un code, ou `null`. */
export type BarcodeReader = (video: HTMLVideoElement) => Promise<string | null>;

/** Ce que porte une pièce ou un carton : un GTIN, une étiquette interne en Code 128, un code d'expédition. */
const WANTED_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf', 'qr_code'] as const;
/** Sans lui, la caméra ne lirait pas une étiquette de vêtement : autant ne pas la proposer. */
const REQUIRED_FORMAT = 'ean_13';

/** La part de l'API qu'on appelle : elle n'est pas dans les types du DOM de TypeScript. */
interface Detector {
  detect(source: CanvasImageSource): Promise<readonly { readonly rawValue: string }[]>;
}
interface DetectorClass {
  new (options: { readonly formats: readonly string[] }): Detector;
  getSupportedFormats(): Promise<readonly string[]>;
}

function isDetectorClass(value: unknown): value is DetectorClass {
  return typeof value === 'function' && 'getSupportedFormats' in value;
}

/**
 * **Le lecteur de codes-barres de ce navigateur**, par `BarcodeDetector`
 * (`plan-stock.md`, § 6) ; `null` s'il n'en a pas, ou s'il ne lit pas les
 * GTIN. Le décodeur de secours du dépôt (jsQR, `frame-decoder.ts`) ne lit que
 * les QR : il n'aiderait pas ici.
 */
export async function barcodeReader(): Promise<BarcodeReader | null> {
  const found: unknown = Reflect.get(globalThis, 'BarcodeDetector');
  if (!isDetectorClass(found) || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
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
      const [code] = await detector.detect(video);
      return code?.rawValue ?? null;
    } catch {
      // Une image pas encore prête lève : le tour suivant réessaie.
      return null;
    }
  };
}
