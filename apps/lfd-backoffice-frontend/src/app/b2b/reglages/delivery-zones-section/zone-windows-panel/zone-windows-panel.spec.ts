import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  DeliveryZoneView,
  DeliveryZoneWindowRulePayload,
  DeliveryZoneWindowsPayload,
  DeliveryZoneWindowsView,
} from '@lfd/contracts';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { DeliveryZonesService } from '../../delivery-zones.service';
import { ZoneWindowsPanel } from './zone-windows-panel';

/**
 * **Les fenêtres d'une zone.** Ce que le panneau tient : la grille part en
 * bloc, source comprise ; repasser au commercial n'efface aucune règle (D3) et
 * l'écran le dit ; un refus du serveur reste dans le panneau.
 */

const VAL: DeliveryZoneView = {
  id: 'zone_1',
  postalPrefixes: ['73150'],
  label: 'Val d’Isère',
  fee: { mode: 'amount', cents: 500 },
};

const MORNING: DeliveryZoneWindowRulePayload = {
  weekday: null,
  startTime: '06:00',
  endTime: '09:00',
  slotMinutes: 60,
  badge: null,
};

class FakeZones {
  readonly saved: DeliveryZoneWindowsPayload[] = [];
  refusal: unknown = null;
  constructor(private readonly view: DeliveryZoneWindowsView) {}

  windows(): Promise<DeliveryZoneWindowsView> {
    return Promise.resolve(this.view);
  }

  saveWindows(_id: string, payload: DeliveryZoneWindowsPayload): Promise<void> {
    this.saved.push(payload);
    return this.refusal === null ? Promise.resolve() : Promise.reject(this.refusal);
  }
}

interface Harness {
  readonly fixture: ComponentFixture<ZoneWindowsPanel>;
  readonly zones: FakeZones;
  readonly ref: FoldPanelRef<boolean>;
  readonly opened: DeliveryZoneWindowRulePayload[];
  readonly configs: { readonly side?: string; readonly stack?: boolean }[];
}

async function mount(view: DeliveryZoneWindowsView, canWrite = true): Promise<Harness> {
  const zones = new FakeZones(view);
  const ref = new FoldPanelRef<boolean>(1, () => undefined);
  const opened: DeliveryZoneWindowRulePayload[] = [];
  const configs: { readonly side?: string; readonly stack?: boolean }[] = [];
  const panels = {
    open: (_component: unknown, config: { readonly side?: string; readonly stack?: boolean }) => {
      configs.push(config);
      return { closed: Promise.resolve(opened.shift()) };
    },
  };
  TestBed.configureTestingModule({
    imports: [ZoneWindowsPanel],
    providers: [
      { provide: DeliveryZonesService, useValue: zones },
      { provide: FoldPanelRef, useValue: ref },
      { provide: FoldPanelHostService, useValue: panels },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(ZoneWindowsPanel);
  fixture.componentRef.setInput('data', { zone: VAL, canWrite });
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, zones, ref, opened, configs };
}

const text = (fixture: ComponentFixture<ZoneWindowsPanel>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('ZoneWindowsPanel', () => {
  /**
   * Régression : la règle s'ouvrait à droite, sous la boîte centrée de la zone ;
   * « Ajouter la règle » refermait la zone sans rien garder.
   */
  it('ouvre la règle du même côté que la boîte de la zone, empilée dessus', async () => {
    const { fixture, configs } = await mount({ zoneId: 'zone_1', source: 'generated', rules: [] });

    await fixture.componentInstance['addRule']();

    expect(configs).toEqual([expect.objectContaining({ side: 'center', stack: true })]);
  });

  it('montre les deux rendus de la grille pour le jour choisi', async () => {
    const { fixture } = await mount({ zoneId: 'zone_1', source: 'generated', rules: [MORNING] });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelectorAll('[data-preview-slots] li')).toHaveLength(3);
    expect(host.querySelectorAll('[data-preview-deadlines] li')).toHaveLength(4);
    expect(text(fixture)).toContain('avant 09:00');
  });

  it('enregistre la source et toutes les règles d’un bloc, puis ferme', async () => {
    const { fixture, zones, ref, opened } = await mount({
      zoneId: 'zone_1',
      source: 'commercial',
      rules: [],
    });
    const close = vi.spyOn(ref, 'close');
    const panel = fixture.componentInstance;
    panel['setSource']('generated');
    opened.push({ ...MORNING, weekday: 'sat', badge: 'Samedi matin' });
    await panel['addRule']();

    await panel['save']();

    expect(zones.saved).toEqual([
      {
        source: 'generated',
        rules: [{ ...MORNING, weekday: 'sat', badge: 'Samedi matin' }],
      },
    ]);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('repasser au commercial garde les règles, et l’écran le dit', async () => {
    const { fixture, zones } = await mount({
      zoneId: 'zone_1',
      source: 'generated',
      rules: [MORNING],
    });
    const panel = fixture.componentInstance;

    panel['setSource']('commercial');
    fixture.detectChanges();
    await panel['save']();

    expect(zones.saved).toEqual([{ source: 'commercial', rules: [MORNING] }]);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-rules-kept]'),
    ).not.toBeNull();
  });

  it('un refus du serveur reste dans le panneau, avec son message', async () => {
    const { fixture, zones, ref } = await mount({
      zoneId: 'zone_1',
      source: 'commercial',
      rules: [],
    });
    const close = vi.spyOn(ref, 'close');
    zones.refusal = {
      status: 409,
      error: { message: 'Une zone générée demande au moins une règle.' },
    };
    const panel = fixture.componentInstance;

    panel['setSource']('generated');
    await panel['save']();
    fixture.detectChanges();

    expect(close).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('Une zone générée demande au moins une règle.');
  });

  it('en lecture seule, ni enregistrement ni ajout', async () => {
    const { fixture } = await mount(
      { zoneId: 'zone_1', source: 'generated', rules: [MORNING] },
      false,
    );

    expect(text(fixture)).not.toContain('Ajouter une règle');
    expect(text(fixture)).not.toContain('Enregistrer');
  });
});
