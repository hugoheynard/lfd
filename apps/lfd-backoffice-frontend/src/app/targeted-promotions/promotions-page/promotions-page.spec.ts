import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PromotionListView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { promotionView } from '../promotion.testing';
import { PromotionsService } from '../promotions.service';
import { PromotionsPage } from './promotions-page';

async function render(list: () => Promise<PromotionListView>, pickupId?: string) {
  const asked: (string | null)[] = [];
  let companiesRead = 0;
  TestBed.configureTestingModule({
    imports: [PromotionsPage],
    providers: [
      provideRouter([]),
      // Sans `b2b_pricing:read` : la carte « Fiches du comptoir » a sa propre spec.
      { provide: PermissionsStore, useValue: { can: () => false } },
      {
        provide: PromotionsService,
        useValue: {
          list: (id: string | null) => {
            asked.push(id);
            return list();
          },
          pickupNames: async () => new Map([['pk_coeur', 'Cœur de station']]),
          zoneNames: async () => new Map([['z_centre', 'Centre']]),
          companyNames: async () => {
            companiesRead += 1;
            return new Map([['co_1', 'Hôtel Alpes']]);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(PromotionsPage);
  if (pickupId !== undefined) {
    fixture.componentRef.setInput('pickupId', pickupId);
  }
  await fixture.whenStable();
  fixture.detectChanges();
  return { root: fixture.nativeElement as HTMLElement, asked, companiesRead: () => companiesRead };
}

const LEGACY: PromotionListView = {
  source: 'legacy',
  editable: false,
  promotions: [
    promotionView(),
    promotionView({ id: 'p2', internalName: 'Noël', state: 'scheduled' }),
    promotionView({ id: 'p3', internalName: 'Ancienne', state: 'archived' }),
  ],
};

describe('PromotionsPage', () => {
  it('dit la lecture seule avant la bascule', async () => {
    const { root } = await render(async () => LEGACY);
    expect(root.textContent).toContain("Les promotions s'appliqueront à la bascule");
  });

  it('range par état : les actives d’abord, compte chaque onglet', async () => {
    const { root } = await render(async () => LEGACY);
    expect(root.textContent).toContain('Croissants d’automne');
    expect(root.textContent).not.toContain('Noël');
    expect(root.textContent).toContain('Programmées');
    expect(root.querySelector('[data-brief-value]')?.textContent).toBe('−20 %');
    expect(root.textContent).toContain('Tout le monde');
  });

  it('montre la description sous le nom, en une ligne ; sans description, rien', async () => {
    const { root } = await render(async () => ({
      ...LEGACY,
      promotions: [
        promotionView({ description: 'Pour écouler les croissants du mardi' }),
        promotionView({ id: 'p4', internalName: 'Sans description' }),
      ],
    }));
    const lines = [...root.querySelectorAll('.promotion-description')];
    expect(lines.map((line) => line.textContent?.trim())).toEqual([
      'Pour écouler les croissants du mardi',
    ]);
    expect(lines[0]?.getAttribute('title')).toBe('Pour écouler les croissants du mardi');
  });

  it('dit les articles visés, et la case du cumul', async () => {
    const { root } = await render(async () => ({
      ...LEGACY,
      promotions: [promotionView({ cumulative: true })],
    }));
    expect(root.textContent).toContain('Sur quoi');
    expect(root.textContent).toContain('Croissant');
    expect(root.textContent).toContain("S'ajoute aux autres");
  });

  it('nomme une société, et ne lit pas les comptes quand rien ne les nomme', async () => {
    const targeted = await render(async () => ({
      ...LEGACY,
      promotions: [promotionView({ audiences: [{ kind: 'company', companyId: 'co_1' }] })],
    }));
    expect(targeted.root.textContent).toContain('Hôtel Alpes');
    expect(targeted.root.textContent).not.toContain('co_1');
    expect(targeted.companiesRead()).toBe(1);
    TestBed.resetTestingModule();
    expect((await render(async () => LEGACY)).companiesRead()).toBe(0);
  });

  it('se restreint au point demandé et le nomme', async () => {
    const { root, asked } = await render(
      async () => ({ ...LEGACY, editable: true, promotions: [] }),
      'pk_coeur',
    );
    expect(asked).toEqual(['pk_coeur']);
    expect(root.textContent).toContain('Seulement les promotions du retrait à Cœur de station');
    expect(root.textContent).not.toContain("s'appliqueront à la bascule");
  });

  it('une panne se dit en alerte, avec Réessayer', async () => {
    const { root } = await render(async () => {
      throw new Error('réseau');
    });
    expect(root.textContent).toContain('Impossible de charger les promotions');
  });
});
