import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type BarcodeReader, FALLBACK_READER } from '../data/barcode-reader';
import { ScanCamera } from './scan-camera';

const load = vi.fn<() => Promise<BarcodeReader>>();

const stopTrack = vi.fn();
const BOX = { x: 0, y: 0, width: 10, height: 10 };
let visible: string | null = null;

function offerBarcodes(formats: readonly string[]): void {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats(): Promise<readonly string[]> {
        return Promise.resolve(formats);
      }
      detect(): Promise<readonly object[]> {
        return Promise.resolve(
          visible === null ? [] : [{ rawValue: visible, format: 'ean_13', boundingBox: BOX }],
        );
      }
    },
  );
}

function offerCamera(getUserMedia: () => Promise<unknown>): void {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
}

async function render() {
  TestBed.configureTestingModule({ providers: [{ provide: FALLBACK_READER, useValue: load }] });
  const fixture = TestBed.createComponent(ScanCamera);
  const codes: string[] = [];
  fixture.componentInstance.scanned.subscribe((code) => codes.push(code));
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  return {
    fixture,
    camera: fixture.componentInstance,
    codes,
    root: fixture.nativeElement as HTMLElement,
  };
}

afterEach(() => {
  visible = null;
  stopTrack.mockClear();
  load.mockReset();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const opened = async () => ({ getTracks: () => [{ stop: stopTrack }] });

describe('ScanCamera', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  });

  it('sans caméra, pas de bouton : la phrase dit quoi faire', async () => {
    const { root } = await render();
    expect(root.querySelector('[data-camera-on]')).toBeNull();
    expect(root.querySelector('[data-camera-unsupported]')?.textContent).toContain('douchette');
  });

  it('distingue le refus d’une caméra indisponible, garde le bouton, et ne charge rien', async () => {
    let error = new DOMException('non', 'NotAllowedError');
    offerCamera(() => Promise.reject(error));
    const { fixture, camera, root } = await render();
    await camera.start();
    await fixture.whenStable();
    expect(root.querySelector('[data-camera-denied]')?.textContent).toContain('iPhone');
    error = new DOMException('non', 'NotFoundError');
    await camera.start();
    await fixture.whenStable();
    expect(root.querySelector('[data-camera-unavailable]')).not.toBeNull();
    expect(root.querySelector('[data-camera-on]')).not.toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    ['sans BarcodeDetector', null],
    ['avec un BarcodeDetector qui ne lit que les QR', ['qr_code']],
  ])('%s, prend le lecteur de secours, à l’allumage seulement', async (_, formats) => {
    offerCamera(opened);
    if (formats !== null) {
      offerBarcodes(formats);
    }
    load.mockResolvedValue(async () => [{ text: 'FS-A-M', kind: 'qr' }]);
    const { camera, codes } = await render();
    expect(load).not.toHaveBeenCalled();
    await camera.start();
    await vi.waitFor(() => expect(codes).toEqual(['FS-A-M']));
    expect(load).toHaveBeenCalledOnce();
    camera.stop();
  });

  it('le lecteur ne se charge pas : l’écran le dit, éteint la caméra, et réessaie', async () => {
    offerCamera(opened);
    load.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    load.mockResolvedValue(async () => []);
    const { fixture, camera, root } = await render();
    await camera.start();
    await fixture.whenStable();
    expect(root.querySelector('[data-camera-no-reader]')?.textContent).toContain('référence');
    expect(stopTrack).toHaveBeenCalledOnce();
    await camera.start();
    expect(camera.stage()).toBe('scanning');
    camera.stop();
  });

  it('s’éteint quand la page passe en arrière-plan', async () => {
    offerCamera(opened);
    offerBarcodes(['ean_13']);
    const { camera } = await render();
    await camera.start();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(camera.stage()).toBe('off');
    expect(stopTrack).toHaveBeenCalledOnce();
    hidden.mockRestore();
  });

  it('éteinte puis rallumée pendant l’autorisation, elle ne garde qu’un flux', async () => {
    const answers: (() => void)[] = [];
    offerCamera(
      () =>
        new Promise((resolve) =>
          answers.push(() => resolve({ getTracks: () => [{ stop: stopTrack }] })),
        ),
    );
    offerBarcodes(['ean_13']);
    const { camera } = await render();
    const first = camera.start();
    camera.stop();
    const second = camera.start();
    answers.forEach((answer) => answer());
    await Promise.all([first, second]);
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(camera.stage()).toBe('scanning');
    camera.stop();
    expect(stopTrack).toHaveBeenCalledTimes(2);
  });

  it('un code tenu devant l’image compte une pièce ; éloigné puis représenté, une seconde', async () => {
    offerCamera(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { getTracks: () => [{ stop: stopTrack }] };
    });
    offerBarcodes(['ean_13']);
    const { fixture, camera, codes } = await render();
    visible = '3760123456789';
    await camera.start();
    const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    await wait(500);
    expect(codes).toEqual(['3760123456789']);
    visible = null;
    await wait(1_800);
    visible = '3760123456789';
    await wait(700);
    expect(codes).toHaveLength(2);
    fixture.destroy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
});
