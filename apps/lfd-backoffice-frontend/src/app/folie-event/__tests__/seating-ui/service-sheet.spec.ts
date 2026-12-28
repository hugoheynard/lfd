import { TestBed } from '@angular/core/testing';
import type { SeatingServiceSheetView } from '@lfd/backoffice-contracts';
import { ServiceSheet } from '@lfd/seating-ui';
import { describe, expect, it } from 'vitest';

import { allergies, serviceGuest, serviceSheet } from '../seating-fixtures';

async function render(sheet: SeatingServiceSheetView) {
  const fixture = TestBed.createComponent(ServiceSheet);
  fixture.componentRef.setInput('sheet', sheet);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { root, totals: () => root.querySelector('[data-totals]')?.textContent ?? '' };
}

describe('ServiceSheet', () => {
  it('porte l’heure de lecture et la mention des données de santé', async () => {
    const { root } = await render(serviceSheet([serviceGuest('g', { allergies: allergies() })]));
    expect(root.querySelector('[data-read-at]')?.textContent).toContain('à 19 h 42');
    expect(root.querySelector('[data-health]')?.textContent).toContain(
      'Données de santé, à détruire après le service',
    );
  });

  it('dit l’espace de chaque table quand la soirée en réunit plusieurs', async () => {
    const sheet = serviceSheet([serviceGuest('g')]);
    const tables = sheet.tables.map((table) => ({ ...table, spaceName: 'La Fruitière' }));
    const { root } = await render({ ...sheet, tables });
    expect(root.querySelector('[data-service-table="7"]')?.textContent).toContain(
      'La Fruitière · 1 convive',
    );
  });

  it('sans le droit, ni mention de santé ni total : « Accès réservé »', async () => {
    const { root, totals } = await render(
      serviceSheet([serviceGuest('g')], { allergiesVisible: false, unansweredCount: null }),
    );
    expect(root.querySelector('[data-health]')).toBeNull();
    expect(totals()).toContain('Accès réservé');
    expect(totals()).not.toMatch(/aucune/i);
  });

  it('des convives sans réponse : à relancer, et jamais « tout le monde a répondu »', async () => {
    const { totals } = await render(
      serviceSheet([serviceGuest('g', { allergies: allergies() })], { unansweredCount: 2 }),
    );
    expect(totals()).toContain('2 convives n’ont pas répondu : à relancer.');
    // Rien à côté ne rassure tant qu'une réponse manque.
    expect(totals()).not.toMatch(/aucune|tout le monde/i);
  });

  it('une allergie seulement écrite à la main n’est pas « aucune allergie »', async () => {
    const written = allergies({ answer: 'declared', note: 'kiwi' });
    const { totals } = await render(serviceSheet([serviceGuest('g', { allergies: written })]));
    expect(totals()).not.toMatch(/aucune/i);
  });

  it('sans repas, rien à saisir ni à relancer, mais une réponse donnée s’efface encore', async () => {
    const fixture = TestBed.createComponent(ServiceSheet);
    const given = serviceGuest('g_2', { allergies: allergies({ answer: 'none' }) });
    fixture.componentRef.setInput(
      'sheet',
      serviceSheet([serviceGuest('g_1', { allergies: allergies() }), given], {
        servesMeal: false,
        unansweredCount: 1,
      }),
    );
    fixture.componentRef.setInput('recordsAllergies', true);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-no-meal]')).not.toBeNull();
    expect(root.textContent).not.toContain('à relancer');
    expect(root.querySelector('[data-service-guest="g_1"] [data-record-allergies]')).toBeNull();
    expect(root.querySelector('[data-service-guest="g_2"] [data-record-allergies]')).not.toBeNull();
  });

  it('range à part les convives sans place, et dit qu’il n’y a personne', async () => {
    const { root } = await render(
      serviceSheet([], { unseated: [serviceGuest('g', { seatNumber: null })] }),
    );
    expect(root.querySelector('[data-unseated]')?.textContent).toContain('Sans place');
    const none = await render(serviceSheet([], { tables: [] }));
    expect(none.root.textContent).toContain('Aucun convive à table');
  });
});
