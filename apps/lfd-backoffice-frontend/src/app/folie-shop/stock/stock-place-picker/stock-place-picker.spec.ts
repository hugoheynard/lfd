import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldListboxComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { LOCATIONS } from '../__tests__/stock-fixture';
import { StockPlacePicker } from './stock-place-picker';

/** Les choix plats d'une liste ; le sélecteur n'en groupe aucun. */
function optionLabels(box: FoldListboxComponent<string>): string[] {
  return (box.options() ?? []).map((option) => option.label);
}

async function render(inputs: Readonly<Record<string, unknown>>) {
  const fixture = TestBed.createComponent(StockPlacePicker);
  fixture.componentRef.setInput('locations', LOCATIONS);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  const labels = (): string[][] =>
    fixture.debugElement
      .queryAll(By.directive(FoldListboxComponent))
      .map((box) => optionLabels(box.componentInstance as FoldListboxComponent<string>));
  return { picker: fixture.componentInstance, labels };
}

describe('StockPlacePicker', () => {
  it('ne propose que les sortes demandées', async () => {
    const { labels } = await render({ kinds: ['warehouse'] });
    expect(labels()).toEqual([['Entrepôt de Lyon — Entrepôt']]);
  });

  it('propose pour l’en-ligne les adresses de son entrepôt, même hors des sortes proposées', async () => {
    const { labels } = await render({ kinds: ['online'], withBin: true, locationId: 'loc_o' });
    expect(labels()[1]).toEqual(['A-03-2', 'GENERAL']);
  });

  it('vide l’adresse quand l’emplacement change, pas quand on le reprend', async () => {
    const { picker } = await render({ withBin: true, locationId: 'loc_w', binId: 'bin_a' });
    picker.chooseLocation('loc_w');
    expect(picker.binId()).toBe('bin_a');
    picker.chooseLocation('loc_q');
    expect(picker.locationId()).toBe('loc_q');
    expect(picker.binId()).toBeNull();
  });
});
