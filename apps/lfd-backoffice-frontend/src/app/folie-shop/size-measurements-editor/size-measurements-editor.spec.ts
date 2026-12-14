import { TestBed } from '@angular/core/testing';
import type { FolieShopMeasurementInput } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { SizeMeasurementsEditor } from './size-measurements-editor';

async function render() {
  const fixture = TestBed.createComponent(SizeMeasurementsEditor);
  fixture.componentRef.setInput('code', 'M');
  fixture.componentRef.setInput('measurements', [
    { name: { fr: 'Tour de poitrine', en: 'Chest' }, minMm: 960, maxMm: 1010 },
    { name: { fr: 'Longueur' }, minMm: 720, maxMm: 720 },
  ]);
  await fixture.whenStable();
  const saved: (readonly FolieShopMeasurementInput[])[] = [];
  fixture.componentInstance.save.subscribe((payload) => saved.push(payload));
  return { editor: fixture.componentInstance, saved };
}

describe('SizeMeasurementsEditor', () => {
  it('lit une valeur exacte sans maximum, et la renvoie sans maximum', async () => {
    const { editor, saved } = await render();
    expect(editor.rows()[1]).toMatchObject({ minMm: 720, maxMm: null });

    editor.submit();
    expect(saved).toEqual([
      [
        { name: { fr: 'Tour de poitrine', en: 'Chest' }, minMm: 960, maxMm: 1010 },
        { name: { fr: 'Longueur' }, minMm: 720 },
      ],
    ]);
  });

  it('n’enregistre pas une ligne incomplète', async () => {
    const { editor, saved } = await render();
    editor.add();
    editor.submit();
    expect(saved).toEqual([]);

    editor.setName(2, 'Tour de taille');
    editor.setMin(2, 800);
    editor.removeAt(0);
    editor.submit();
    expect(saved[0]?.map((row) => row.name.fr)).toEqual(['Longueur', 'Tour de taille']);
  });
});
