import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScanCamera } from './scan-camera';

const stopTrack = vi.fn();
let visible: string | null = null;

function offerBarcodes(formats: readonly string[]): void {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats(): Promise<readonly string[]> {
        return Promise.resolve(formats);
      }
      detect(): Promise<readonly { rawValue: string }[]> {
        return Promise.resolve(visible === null ? [] : [{ rawValue: visible }]);
      }
    },
  );
}

function offerCamera(getUserMedia: () => Promise<unknown>): void {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
}

async function render() {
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
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ScanCamera', () => {
  it('sans BarcodeDetector, pas de bouton : la phrase dit quoi faire', async () => {
    offerCamera(() => Promise.reject(new Error('jamais demandée')));
    const { root } = await render();
    expect(root.querySelector('[data-camera-on]')).toBeNull();
    expect(root.querySelector('[data-camera-unsupported]')?.textContent).toContain('douchette');
  });

  it('un navigateur qui ne lit que les QR ne propose pas la caméra', async () => {
    offerCamera(() => Promise.reject(new Error('jamais demandée')));
    offerBarcodes(['qr_code']);
    expect((await render()).root.querySelector('[data-camera-unsupported]')).not.toBeNull();
  });

  it('dit le refus de la caméra, et garde le bouton', async () => {
    offerCamera(() => Promise.reject(new Error('refusée')));
    offerBarcodes(['ean_13', 'code_128']);
    const { fixture, camera, root } = await render();
    await camera.start();
    await fixture.whenStable();
    expect(root.querySelector('[data-camera-denied]')).not.toBeNull();
    expect(root.querySelector('[data-camera-on]')).not.toBeNull();
  });

  it('un code tenu devant l’image compte une pièce ; éloigné puis représenté, une seconde', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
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
    await wait(1_300);
    visible = '3760123456789';
    await wait(300);
    expect(codes).toHaveLength(2);
    fixture.destroy();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
});
