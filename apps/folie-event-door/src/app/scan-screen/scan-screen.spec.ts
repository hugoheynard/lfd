import { Component, output } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';

import { ServerDouble, ticket } from '../data/__tests__/door-fixture';
import { Door } from '../data/door';
import { DoorApi } from '../data/door-api';
import { DoorDesk } from '../data/door-desk';
import { MemoryDoorStore } from '../data/door-store';
import { DeviceSignals } from '../device/signals';
import { QrCamera } from '../qr-camera/qr-camera';
import { ScanScreen } from './scan-screen';

@Component({ selector: 'app-qr-camera', template: '' })
class CameraDouble {
  readonly scanned = output<string>();
}

const said: string[] = [];
let fixture: ComponentFixture<ScanScreen>;
let server: ServerDouble;

const page = () => fixture.nativeElement as HTMLElement;
const find = (selector: string) => page().querySelector<HTMLElement>(selector);
async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await fixture.whenStable();
}

beforeEach(async () => {
  said.length = 0;
  server = new ServerDouble([
    ticket('t1', { holderName: 'Ana Lopez', attendeeName: 'Zoé Petit' }),
    ticket('t2', { holderName: 'Bruno', state: 'cancelled', given: true }),
  ]);
  TestBed.configureTestingModule({
    providers: [
      { provide: DoorApi, useValue: server },
      {
        provide: DeviceSignals,
        useValue: {
          say: (what: string) => said.push(what),
          stayAwake: () => Promise.resolve(),
          mayRest: () => Promise.resolve(),
        },
      },
    ],
  }).overrideComponent(ScanScreen, {
    remove: { imports: [QrCamera] },
    add: { imports: [CameraDouble] },
  });
  const door = TestBed.inject(Door);
  await door.start(() => Promise.resolve(new MemoryDoorStore()));
  await door.openWith('code');
  fixture = TestBed.createComponent(ScanScreen);
  await fixture.whenStable();
});

async function search(name: string): Promise<void> {
  await click('[data-search]');
  const field = page().querySelector<HTMLInputElement>('app-name-search input');
  if (field === null) {
    throw new Error('Le champ de recherche manque.');
  }
  field.value = name;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

describe('l’écran de scan', () => {
  it('trouve par le nom, fait entrer, dit qui et invité de qui', async () => {
    await search('zoe');
    await click('[data-found]');
    const verdict = find('[data-verdict="enter"]');
    expect(verdict?.textContent).toContain('Entrez');
    expect(verdict?.textContent).toContain('Zoé Petit');
    expect(verdict?.textContent).toContain('Invité de Ana Lopez');
    expect(said).toEqual(['enter']);
    await click('[data-dismiss]');
    expect(find('[data-present]')?.textContent).toContain('1');
    expect(find('[data-entered]')?.textContent).toContain('1 entré sur 1 billet');
  });

  it('un refus dit pourquoi, reste, et ne compte personne tant qu’on n’insiste pas', async () => {
    await search('bruno');
    await click('[data-found]');
    expect(find('[data-verdict="given"]')?.textContent).toContain('Billet donné');
    expect(said).toEqual(['refuse']);
    await click('[data-dismiss]');
    expect(TestBed.inject(DoorDesk).passages()).toEqual([]);
    await search('bruno');
    await click('[data-found]');
    await click('[data-force]');
    expect(TestBed.inject(DoorDesk).passages()).toMatchObject([{ ticketId: 't2', forced: true }]);
    expect(find('[data-counted]')?.textContent).toContain('Entrée comptée');
  });

  it('un QR d’une clé retirée se dit à renvoyer, et la personne entre par son nom', async () => {
    server.keys = { verificationKeys: [], withdrawnKids: ['old'] };
    await TestBed.inject(Door).loadList();
    const camera = fixture.debugElement.query(By.directive(CameraDouble));
    camera.triggerEventHandler('scanned', 'old.t1.AAAA');
    await expect.poll(() => find('[data-verdict="withdrawn"]')).not.toBeNull();
    const said = find('[data-verdict="withdrawn"]')?.textContent;
    expect(said).toContain('Billet à faire renvoyer');
    expect(said).not.toContain('Ana Lopez');
    await click('[data-dismiss]');
    await search('zoe');
    await click('[data-found]');
    expect(find('[data-verdict="enter"]')?.textContent).toContain('Zoé Petit');
  });

  it('compte une entrée sans billet et une sortie', async () => {
    await click('[data-walk-in]');
    await click('[data-walk-in]');
    await click('[data-exit]');
    expect(find('[data-present] strong')?.textContent).toBe('1');
    expect(find('[data-counted]')?.textContent).toContain('Sortie comptée');
  });
});
