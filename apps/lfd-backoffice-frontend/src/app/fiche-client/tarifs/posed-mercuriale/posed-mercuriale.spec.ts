import { TestBed } from '@angular/core/testing';
import type { PosedMercurialeStatus, PosedMercurialeView } from '@lfd/contracts';
import type { CustomerCataloguePricesView, StaffPermission } from '@lfd/backoffice-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CompanyDetailStore } from '../../../comptes-clients/company-cache/company-detail.store';
import { NotifyService } from '../../../notify.service';
import { PromotionsService } from '../../../targeted-promotions/promotions.service';
import { CompanyPricingService } from '../company-pricing.service';
import { PosedMercuriale } from './posed-mercuriale';

/**
 * « Corriger les dates » ne s'offre que sur une mercuriale **à venir**, et
 * avec le droit d'écriture : une mercuriale commencée garde ses dates.
 */

const mercuriale = (status: PosedMercurialeStatus): PosedMercurialeView => ({
  id: 'merc_1',
  label: 'Mercuriale 2026',
  validFrom: '2027-01-01T00:00:00.000Z',
  validTo: null,
  status,
  ruleCount: 0,
  skuCount: 0,
  createdBy: 'staff_1',
  createdByName: 'Marie Curie',
  lines: [],
});

const CATALOGUE: CustomerCataloguePricesView = {
  at: '2026-12-03T09:00:00.000Z',
  audience: 'pro',
  items: [
    {
      sku: 'VIE-001-1',
      name: 'Croissant',
      shelfName: 'Viennoiseries',
      unitPriceMillicents: 70_000,
      unitPriceTtcCents: 74,
      catalogPriceMillicents: 100_000,
      vatRatePercent: 5.5,
      saleUnit: 'piece',
      minQuantity: null,
      promotionNames: [],
      lockedReason: null,
    },
  ],
};

async function render(
  status: PosedMercurialeStatus,
  granted: readonly StaffPermission[],
  catalogueReads: string[] = [],
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [PosedMercuriale],
    providers: [
      {
        provide: CompanyPricingService,
        useValue: {
          cataloguePrices: (companyId: string) => {
            catalogueReads.push(companyId);
            return Promise.resolve(CATALOGUE);
          },
        },
      },
      {
        provide: CompanyDetailStore,
        useValue: {
          get: () => Promise.resolve({ enseigne: 'Maison Remisée', raisonSociale: 'SAS MR' }),
        },
      },
      { provide: NotifyService, useValue: { error: () => undefined } },
      { provide: PromotionsService, useValue: { list: () => Promise.resolve({ promotions: [] }) } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(PosedMercuriale);
  fixture.componentRef.setInput('companyId', 'co_1');
  fixture.componentRef.setInput('mercuriale', mercuriale(status));
  fixture.componentRef.setInput('categories', []);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const WRITE: readonly StaffPermission[] = ['b2b_pricing:read', 'b2b_pricing:write'];

describe('PosedMercuriale — « Corriger les dates »', () => {
  it('s’offre sur une mercuriale à venir, avec le droit d’écriture', async () => {
    const element = await render('scheduled', WRITE);
    expect(element.querySelector('[data-correct-window]')?.textContent).toContain(
      'Corriger les dates',
    );
  });

  it.each(['active', 'suspended', 'expired'] as const)('ne s’offre pas : %s', async (status) => {
    const element = await render(status, WRITE);
    expect(element.querySelector('[data-correct-window]')).toBeNull();
  });

  it('ne s’offre pas à un lecteur seul', async () => {
    const element = await render('scheduled', ['b2b_pricing:read']);
    expect(element.querySelector('[data-correct-window]')).toBeNull();
  });
});

describe('PosedMercuriale — l’export en CSV', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offre deux choix : la mercuriale seule, ou tout le catalogue au prix du client', async () => {
    const element = await render('active', ['b2b_pricing:read']);
    element.querySelector<HTMLButtonElement>('[data-export-menu]')?.click();
    await TestBed.inject(CompanyDetailStore).get('co_1');
    expect(document.body.querySelector('[data-export-mercuriale]')?.textContent).toContain(
      'La mercuriale seule',
    );
    expect(document.body.querySelector('[data-export-catalogue]')?.textContent).toContain(
      'Tout le catalogue au prix du client',
    );
  });

  it('« tout le catalogue » lit le rayon du client et télécharge un CSV daté', async () => {
    const reads: string[] = [];
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      if (blob instanceof Blob) {
        created.push(blob);
      }
      return 'blob:catalogue';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });

    const element = await render('active', ['b2b_pricing:read'], reads);
    element.querySelector<HTMLButtonElement>('[data-export-menu]')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    document.body.querySelector<HTMLElement>('[data-export-catalogue] button')?.click();
    for (let turn = 0; turn < 3; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve));
    }

    expect(reads).toEqual(['co_1']);
    expect(clicked).toEqual(['catalogue-maison-remisee-2026-12-03.csv']);
    // Le contenu est éprouvé par `catalogue-csv.spec.ts` ; ici, un seul CSV.
    expect(created.map((blob) => blob.type)).toEqual(['text/csv;charset=utf-8']);
  });
});
