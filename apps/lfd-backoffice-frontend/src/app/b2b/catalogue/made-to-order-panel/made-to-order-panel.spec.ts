import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ArticleReservationView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { MadeToOrderService } from '../made-to-order.service';
import { MadeToOrderPanel } from './made-to-order-panel';

/** Le panneau « Attribuer » d'un article sur mesure (plan des articles sur mesure, R3-2). */

class FakeMadeToOrder {
  view: ArticleReservationView = {
    sku: 'TAR-001-1',
    name: 'Tarte citron',
    isCustomRecipe: true,
    reservedVisibility: 'hidden',
    holders: [
      {
        companyId: 'co_1',
        companyName: 'Le Fournil d’Anna',
        // Affiché seulement, comparé à aucune horloge.
        reservedAt: '2026-01-15T10:00:00.000Z',
        reservedByName: null,
      },
    ],
  };
  readonly sent: string[] = [];

  ofArticle(): Promise<ArticleReservationView> {
    return Promise.resolve(this.view);
  }

  reserve(_sku: string, companyId: string): Promise<void> {
    this.sent.push(`reserve:${companyId}`);
    return Promise.resolve();
  }

  release(_sku: string, companyId: string): Promise<void> {
    this.sent.push(`release:${companyId}`);
    return Promise.resolve();
  }

  setReservedVisibility(_sku: string, visibility: string): Promise<void> {
    this.sent.push(`visibility:${visibility}`);
    return Promise.resolve();
  }
}

async function render(
  api: FakeMadeToOrder,
  closes: unknown[] = [],
  can: (permission: string) => boolean = () => true,
) {
  TestBed.configureTestingModule({
    imports: [MadeToOrderPanel],
    providers: [
      provideRouter([]),
      { provide: MadeToOrderService, useValue: api },
      { provide: AdminCompaniesService, useValue: { list: () => Promise.resolve([]) } },
      { provide: PermissionsStore, useValue: { can } },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      { provide: FoldPanelRef, useValue: new FoldPanelRef(1, (result) => closes.push(result)) },
    ],
  });
  const fixture: ComponentFixture<MadeToOrderPanel> = TestBed.createComponent(MadeToOrderPanel);
  fixture.componentRef.setInput('data', { sku: 'TAR-001-1', name: 'Tarte citron' });
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<MadeToOrderPanel>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

describe('MadeToOrderPanel', () => {
  it('nomme les comptes réservataires, sans plus annoncer un mur à venir', async () => {
    const fixture = await render(new FakeMadeToOrder());

    expect(text(fixture)).toContain('Réservé à 1 compte');
    expect(text(fixture)).toContain('Le Fournil d’Anna');
    // Le mur est bâti (L1b, 2026-10-30) : l'annonce d'attente est partie.
    expect(text(fixture)).not.toContain('prochain déploiement');
  });

  /** Le sur mesure a son droit à part de `lfc_catalog` (Hugo, 2026-10-30). */
  it('`lfc_catalog:write` sans `lfc_made_to_order:write` : lecture seule', async () => {
    const fixture = await render(new FakeMadeToOrder(), [], (permission) =>
      ['lfc_catalog:write', 'lfc_made_to_order:read'].includes(permission),
    );

    expect(text(fixture)).toContain('Le Fournil d’Anna');
    expect(text(fixture)).not.toContain('Enregistrer');
  });

  it('ne propose plus de cocher « sur mesure » : le fait vit sur la fiche', async () => {
    const fixture = await render(new FakeMadeToOrder());
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('input[type="checkbox"]')).toBeNull();
    expect(text(fixture)).toContain('Ajouter un client');
  });

  it('sans compte réservataire, dit qu’aucun pro ne le voit', async () => {
    const api = new FakeMadeToOrder();
    api.view = { ...api.view, holders: [] };
    const fixture = await render(api);

    expect(text(fixture)).toContain('Réservé à aucun compte : aucun pro ne le voit');
  });

  it('retirer un compte ne part qu’à Enregistrer', async () => {
    const api = new FakeMadeToOrder();
    const closes: unknown[] = [];
    const fixture = await render(api, closes);
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

    button('Retirer')?.click();
    await settle(fixture);
    expect(text(fixture)).toContain('Réservé à aucun compte');
    expect(api.sent).toEqual([]);

    button('Enregistrer')?.click();
    await settle(fixture);
    expect(api.sent).toEqual(['release:co_1']);
    expect(closes).toEqual([true]);
  });

  it('la visibilité ne part qu’à Enregistrer', async () => {
    const api = new FakeMadeToOrder();
    const closes: unknown[] = [];
    const fixture = await render(api, closes);
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

    expect(button('Enregistrer')?.disabled).toBe(true);
    button('Visible, non commandable')?.click();
    await settle(fixture);
    expect(api.sent).toEqual([]);

    button('Enregistrer')?.click();
    await settle(fixture);
    expect(api.sent).toEqual(['visibility:visible_locked']);
    expect(closes).toEqual([true]);
  });

  it('Annuler avec des changements demande, et Abandonner n’envoie rien', async () => {
    const api = new FakeMadeToOrder();
    const closes: unknown[] = [];
    const fixture = await render(api, closes);
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

    button('Visible, non commandable')?.click();
    await settle(fixture);
    button('Annuler')?.click();
    await settle(fixture);

    expect(closes).toEqual([]);
    expect(text(fixture)).toContain('Des modifications ne sont pas enregistrées');

    button('Abandonner')?.click();
    await settle(fixture);
    expect(api.sent).toEqual([]);
    expect(closes).toEqual([undefined]);
  });

  it('un échec garde la saisie et laisse le panneau ouvert', async () => {
    const api = new FakeMadeToOrder();
    api.setReservedVisibility = () => Promise.reject(new Error('panne'));
    const closes: unknown[] = [];
    const fixture = await render(api, closes);
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string): HTMLButtonElement | undefined =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

    button('Visible, non commandable')?.click();
    await settle(fixture);
    button('Enregistrer')?.click();
    await settle(fixture);

    expect(text(fixture)).toContain("n'a pas pu être enregistré");
    expect(button('Enregistrer')?.disabled).toBe(false);
    expect(closes).toEqual([]);
  });
});

async function settle(fixture: ComponentFixture<MadeToOrderPanel>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}
