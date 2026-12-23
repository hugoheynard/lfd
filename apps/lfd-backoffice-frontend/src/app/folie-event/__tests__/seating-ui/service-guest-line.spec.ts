import { TestBed } from '@angular/core/testing';
import type { SeatingServiceGuestView } from '@lfd/backoffice-contracts';
import { ServiceGuestLine } from '@lfd/seating-ui';
import { describe, expect, it } from 'vitest';

import { allergies, serviceGuest } from '../seating-fixtures';

async function read(change: Partial<SeatingServiceGuestView>): Promise<string> {
  const fixture = TestBed.createComponent(ServiceGuestLine);
  fixture.componentRef.setInput('guest', serviceGuest('g', change));
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return (root.querySelector('[data-allergies]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('ServiceGuestLine', () => {
  it('« Sans réponse », jamais « Aucune »', async () => {
    const text = await read({ allergies: allergies() });
    expect(text).toContain('Sans réponse');
    expect(text).not.toMatch(/aucune|réservé/i);
  });

  it('« Aucune » : la personne l’a dit', async () => {
    const text = await read({ allergies: allergies({ answer: 'none' }) });
    expect(text).toContain('Aucune');
    expect(text).not.toMatch(/sans réponse|réservé/i);
  });

  it('la liste et sa précision', async () => {
    const text = await read({
      allergies: allergies({
        answer: 'declared',
        choices: [
          { kind: 'category', key: 'nuts', label: 'Fruits à coque' },
          { kind: 'entry', key: 'buckwheat', label: 'Sarrasin' },
        ],
        note: 'même en traces',
      }),
    });
    expect(text).toContain('Fruits à coque, Sarrasin');
    expect(text).toContain('Précision : même en traces');
    expect(text).not.toMatch(/aucune|sans réponse|réservé/i);
  });

  it('champ absent : « Accès réservé », ni « Aucune » ni « Sans réponse »', async () => {
    const text = await read({});
    expect(text).toContain('Accès réservé');
    expect(text).not.toMatch(/aucune|sans réponse/i);
  });

  it('deux « invité de » de la même réservation se distinguent par leur place', async () => {
    const labelOf = async (seatNumber: number) => {
      TestBed.resetTestingModule();
      const fixture = TestBed.createComponent(ServiceGuestLine);
      const guest = serviceGuest('g', { name: null, seatNumber, allergies: allergies() });
      fixture.componentRef.setInput('guest', guest);
      fixture.componentRef.setInput('editable', true);
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;
      return root.querySelector('[data-record-allergies]')?.getAttribute('aria-label') ?? '';
    };
    expect(await labelOf(1)).toContain('place 1');
    expect(await labelOf(2)).toContain('place 2');
  });
});
