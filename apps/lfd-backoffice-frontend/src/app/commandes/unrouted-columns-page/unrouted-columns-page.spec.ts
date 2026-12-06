import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { CatalogItemView, UnroutedPlannedColumnView } from '@lfd/contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { AdminCatalogService } from '../catalog.service';
import { UnroutedColumnsService } from '../unrouted-columns.service';
import { UnroutedColumnsPage } from './unrouted-columns-page';

const COLUMN: UnroutedPlannedColumnView = {
  columnId: 'col_1',
  companyId: 'co_1',
  companyName: 'Café du Port',
  buyerUserId: 'u_1',
  serviceDay: '2026-12-07',
  lines: [
    { sku: 'CRO', quantity: 3 },
    { sku: 'GONE', quantity: 2 },
  ],
};

const CROISSANT = { sku: 'CRO', name: 'Croissant' } as Pick<CatalogItemView, 'sku' | 'name'>;

interface Mount {
  readonly list?: ReturnType<typeof vi.fn>;
  readonly draft?: ReturnType<typeof vi.fn>;
  readonly catalogue?: ReturnType<typeof vi.fn>;
  readonly canPlace?: boolean;
}

async function mount(options: Mount = {}): Promise<ComponentFixture<UnroutedColumnsPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: UnroutedColumnsService,
        useValue: {
          list: options.list ?? vi.fn().mockResolvedValue([COLUMN]),
          draft: options.draft ?? vi.fn().mockResolvedValue({ companyId: 'co_1' }),
        },
      },
      {
        provide: AdminCatalogService,
        useValue: { list: options.catalogue ?? vi.fn().mockResolvedValue([CROISSANT]) },
      },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: string) =>
            permission === 'b2b_place_order:write' ? (options.canPlace ?? true) : true,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(UnroutedColumnsPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function text(fixture: ComponentFixture<UnroutedColumnsPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function resumeButton(fixture: ComponentFixture<UnroutedColumnsPage>): HTMLButtonElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector('[data-resume-column]');
}

describe('UnroutedColumnsPage — les commandes planifiées à reprendre', () => {
  it('une ligne par colonne : la société, le jour, les articles par nom, sinon par SKU', async () => {
    const fixture = await mount();
    const content = text(fixture);
    expect(content).toContain('Café du Port');
    expect(content).toContain('lundi 7 décembre');
    expect(content).toContain('3 × Croissant');
    expect(content).toContain('2 × GONE');
  });

  it('un catalogue illisible ne retient pas la liste : les articles se disent par SKU', async () => {
    const fixture = await mount({ catalogue: vi.fn().mockRejectedValue(new Error('403')) });
    expect(text(fixture)).toContain('3 × CRO');
  });

  it('vide, elle le dit', async () => {
    const fixture = await mount({ list: vi.fn().mockResolvedValue([]) });
    expect(text(fixture)).toContain('Aucune commande planifiée à reprendre');
  });

  it('la liste illisible se relance', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('panne')).mockResolvedValue([COLUMN]);
    const fixture = await mount({ list });
    expect(text(fixture)).toContain('Impossible de lire les commandes à reprendre');

    (
      (fixture.nativeElement as HTMLElement).querySelector(
        'fold-empty-state button',
      ) as HTMLButtonElement
    ).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text(fixture)).toContain('Café du Port');
  });

  it('sans le droit de saisir, aucun bouton de reprise', async () => {
    const fixture = await mount({ canPlace: false });
    expect(resumeButton(fixture)).toBeNull();
  });

  it('reprendre crée le brouillon, puis ouvre la saisie avec le retour vers la liste', async () => {
    const draft = vi.fn().mockResolvedValue({ companyId: 'co_1' });
    const fixture = await mount({ draft });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    resumeButton(fixture)?.click();
    await fixture.whenStable();

    expect(draft).toHaveBeenCalledWith('col_1');
    expect(navigate).toHaveBeenCalledWith(['/nouvelle-commande', 'co_1'], {
      queryParams: { retour: '/commandes/a-reprendre' },
    });
  });

  it('un refus affiche la phrase du serveur, et la liste reste', async () => {
    const message = 'Une saisie est déjà en cours pour Café du Port (enregistrée par Léa Martin).';
    const draft = vi
      .fn()
      .mockRejectedValue(
        new HttpErrorResponse({ status: 409, error: { code: 'x', message, requestId: 'r' } }),
      );
    const fixture = await mount({ draft });

    resumeButton(fixture)?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture)).toContain(message);
    expect(text(fixture)).toContain('3 × Croissant');
  });
});
