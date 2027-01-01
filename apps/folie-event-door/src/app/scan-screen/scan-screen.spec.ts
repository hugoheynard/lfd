import { Component, output } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideFoldIcons } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { ServerDouble, ticket } from '../data/__tests__/door-fixture';
import { Door } from '../data/door';
import { DoorApi } from '../data/door-api';
import { DoorDesk } from '../data/door-desk';
import { MemoryDoorStore } from '../data/door-store';
import { DOOR_ICONS } from '../device/door-icons';
import { PhonePreferences } from '../device/phone-preferences';
import { DeviceSignals } from '../device/signals';
import { QrCamera } from '../qr-camera/qr-camera';
import { ScanScreen } from './scan-screen';

@Component({ selector: 'app-qr-camera', template: '<ng-content />' })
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
  localStorage.clear();
  server = new ServerDouble([
    ticket('t1', { holderName: 'Ana Lopez', attendeeName: 'Zoé Petit' }),
    ticket('t2', { holderName: 'Bruno', state: 'cancelled', given: true }),
  ]);
  TestBed.configureTestingModule({
    providers: [
      provideFoldIcons(DOOR_ICONS),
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

/** Un QR lu, signé comme un vrai : la clé n'est pas le sujet ici. */
async function scanned(text: string, level: string): Promise<void> {
  fixture.debugElement.query(By.directive(CameraDouble)).triggerEventHandler('scanned', text);
  await expect.poll(() => find(`[data-level="${level}"]`)).not.toBeNull();
}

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
    expect(find('[data-entered]')?.textContent).toContain('1 entré · 1 billet');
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

  it('annule le dernier comptage', async () => {
    await click('[data-walk-in]');
    await click('[data-walk-in]');
    await click('[data-undo]');
    await expect.poll(() => find('[data-present] strong')?.textContent).toBe('1');
    expect(find('[data-counted]')?.textContent).toContain('Annulé');
    expect(find('[data-undo]')).toBeNull();
  });

  it('un billet hors liste est orange : on cherche son nom sans compter de refus', async () => {
    await scanned('k1.t9.AAAA', 'check');
    expect(said).toEqual(['check']);
    expect(find('[data-verdict]')?.textContent).toContain('À vérifier');
    await click('[data-search-name]');
    expect(find('app-name-search')).not.toBeNull();
    expect(TestBed.inject(DoorDesk).access()?.refusals).toBeUndefined();
  });

  it('recharger sans y arriver le dit, et l’orange reste', async () => {
    await scanned('k1.t9.AAAA', 'check');
    server.failures.push('unreachable');
    await click('[data-reread]');
    await expect.poll(() => find('[data-reload-failed]')).not.toBeNull();
    await click('[data-dismiss]');
    expect(find('[data-verdict]')).toBeNull();
    expect(TestBed.inject(DoorDesk).access()?.refusals).toBe(1);
  });

  it('montre les derniers passages, refus compris, le plus récent d’abord', async () => {
    await search('zoe');
    await click('[data-found]');
    await click('[data-dismiss]');
    await new Promise((resolve) => setTimeout(resolve, 2));
    await search('bruno');
    await click('[data-found]');
    await click('[data-dismiss]');
    const rows = [...page().querySelectorAll('[data-recent] li')].map((row) => row.textContent);
    expect(rows[0]).toContain('Bruno');
    expect(rows[0]).toContain('Billet donné');
    expect(rows[1]).toContain('Zoé Petit');
  });

  it('le filtre « Entrés » ne dit pas « personne » d’un nom qu’il cache', async () => {
    await search('zoe');
    page().querySelectorAll<HTMLInputElement>('[data-filter] input')[2]?.click();
    await fixture.whenStable();
    expect(find('[data-found]')).toBeNull();
    expect(find('[data-none]')?.textContent).toContain('avec ce filtre');
  });

  it('parle anglais quand le téléphone le demande', async () => {
    TestBed.inject(PhonePreferences).speak('en');
    await fixture.whenStable();
    expect(find('[data-search]')?.textContent).toContain('Search');
    await search('zoe');
    await click('[data-found]');
    expect(find('[data-verdict]')?.textContent).toContain('Come in');
  });
});
