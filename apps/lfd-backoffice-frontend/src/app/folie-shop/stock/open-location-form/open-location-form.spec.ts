import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { LOCATIONS } from '../__tests__/stock-fixture';
import { StockLocationsService } from '../data/stock-locations.service';
import { OpenLocationForm } from './open-location-form';

async function render() {
  const refused = vi.fn();
  const created = async () => ({ id: 'loc_new' });
  const api = {
    openPhysical: vi.fn(created),
    openQuarantine: vi.fn(created),
    openOnline: vi.fn(created),
    openTransit: vi.fn(created),
  };
  TestBed.configureTestingModule({
    imports: [OpenLocationForm],
    providers: [
      { provide: NotifyService, useValue: { success: () => {}, refused } },
      { provide: StockLocationsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(OpenLocationForm);
  fixture.componentRef.setInput('locations', LOCATIONS);
  const opened: string[] = [];
  fixture.componentInstance.opened.subscribe((id) => opened.push(id));
  await fixture.whenStable();
  return {
    fixture,
    form: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    opened,
    refused,
  };
}

describe('OpenLocationForm', () => {
  it('ouvre un entrepôt sous une clé d’intention, puis le dit', async () => {
    const { form, api, opened } = await render();
    form.name.set(' Entrepôt de Lille ');
    await form.open();
    expect(api.openPhysical).toHaveBeenCalledWith(
      { kind: 'warehouse', name: 'Entrepôt de Lille' },
      expect.any(String),
    );
    expect(opened).toEqual(['loc_new']);
  });

  it('demande l’entrepôt hôte d’un en-ligne, et rien avant', async () => {
    const { fixture, form, root, api } = await render();
    expect(root.querySelector('[data-host]')).toBeNull();
    form.kind.set('online');
    form.name.set('Site web');
    await fixture.whenStable();
    expect(root.querySelector('[data-host]')).not.toBeNull();
    expect(form.canOpen()).toBe(false);
    form.hostId.set('loc_w');
    await form.open();
    expect(api.openOnline).toHaveBeenCalledWith({ name: 'Site web', hostId: 'loc_w' });
  });

  it('refusé, montre le refus, garde la saisie et renvoie la même clé', async () => {
    const { form, api, opened, refused } = await render();
    api.openPhysical.mockRejectedValueOnce(new Error('réseau'));
    form.name.set('Boutique Bellecour');
    form.kind.set('shop');
    await form.open();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(opened).toEqual([]);
    expect(form.name()).toBe('Boutique Bellecour');
    await form.open();
    const keys = api.openPhysical.mock.calls.map((call: readonly unknown[]) => call[1]);
    expect(keys[0]).toBe(keys[1]);
  });
});
