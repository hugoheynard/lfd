import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LEDGER_EXPORT_MISSING_CODES } from '@lfd/backoffice-contracts';
import type { LegalEntityView } from '@lfd/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { NamedBlob } from '../../comptabilite-dashboard.service';
import { IssuedInvoicesService } from '../../issued-invoices.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { LedgerExportBar } from './ledger-export-bar';

/**
 * Ce que la barre tient : une seule entité se présélectionne ; sans entité
 * choisie, le bouton reste grisé ; le fichier part sous le nom du serveur, pour
 * l'entité et le mois choisis (le mois précédent par défaut) ; un refus du
 * serveur, arrivé en `Blob`, s'affiche tel quel.
 */

/** La barre ne lit que `id` et `name`. */
type EntityName = Pick<LegalEntityView, 'id' | 'name'>;
const entity = (id: string, name: string): EntityName => ({ id, name });

const previousMonth = (): string => {
  const now = new Date();
  const index = now.getUTCFullYear() * 12 + now.getUTCMonth() - 1;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
};

async function mount(
  entities: readonly EntityName[],
  ledgerExport: (entity: string, month: string) => Promise<NamedBlob>,
): Promise<ComponentFixture<LedgerExportBar>> {
  TestBed.configureTestingModule({
    imports: [LedgerExportBar],
    providers: [
      provideRouter([]),
      { provide: LegalEntitiesService, useValue: { list: () => Promise.resolve(entities) } },
      { provide: IssuedInvoicesService, useValue: { ledgerExport } },
    ],
  });
  const fixture = TestBed.createComponent(LedgerExportBar);
  await fixture.whenStable();
  return fixture;
}

const button = (fixture: ComponentFixture<LedgerExportBar>): HTMLButtonElement => {
  const element: unknown = fixture.nativeElement.querySelector('[data-ledger-export]');
  if (!(element instanceof HTMLButtonElement)) throw new Error('bouton absent');
  return element;
};

describe('LedgerExportBar', () => {
  /** Les noms des fichiers enregistrés, lus sur le lien que `saveBlob` clique. */
  let saved: string[];

  beforeEach(() => {
    vi.restoreAllMocks();
    saved = [];
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
  });

  it('nomme le bouton « Export comptable du mois »', async () => {
    const fixture = await mount([entity('le1', 'La Folie Douce')], () =>
      Promise.resolve({ blob: new Blob(), fileName: null }),
    );
    expect(button(fixture).textContent).toContain('Export comptable du mois');
  });

  it('grise le bouton tant qu’aucune entité n’est choisie', async () => {
    const fixture = await mount(
      [entity('le1', 'La Folie Douce'), entity('le2', 'La Folie Coffee')],
      () => Promise.resolve({ blob: new Blob(), fileName: null }),
    );
    expect(button(fixture).disabled).toBe(true);
  });

  it('télécharge le mois précédent de la seule entité, sous le nom du serveur', async () => {
    const asked: string[] = [];
    const fixture = await mount([entity('le1', 'La Folie Douce')], (id, month) => {
      asked.push(`${id}:${month}`);
      return Promise.resolve({ blob: new Blob(['x']), fileName: 'VE3-serveur.csv' });
    });
    expect(button(fixture).disabled).toBe(false);
    button(fixture).click();
    await fixture.whenStable();
    expect(asked).toEqual([`le1:${previousMonth()}`]);
    expect(saved).toEqual(['VE3-serveur.csv']);
  });

  it('affiche au personnel le refus du serveur arrivé en Blob', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: new Blob(
        [JSON.stringify({ code: 'autre', message: 'FA-0042 porte un taux de TVA inconnu.' })],
        {
          type: 'application/json',
        },
      ),
    });
    const fixture = await mount([entity('le1', 'La Folie Douce')], () => Promise.reject(refusal));
    button(fixture).click();
    await fixture.whenStable();
    // `FileReader` répond en tâche : on laisse passer la lecture.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    const error: unknown = fixture.nativeElement.querySelector('[data-ledger-export-error]');
    expect(error instanceof HTMLElement ? error.textContent : '').toContain(
      'FA-0042 porte un taux de TVA inconnu.',
    );
  });

  it('mène aux codes comptables quand un client n’en a pas, et seulement alors', async () => {
    let code = LEDGER_EXPORT_MISSING_CODES;
    const fixture = await mount([entity('le1', 'La Folie Douce')], () =>
      Promise.reject(
        new HttpErrorResponse({
          status: 409,
          error: new Blob([JSON.stringify({ code, message: 'refusé' })]),
        }),
      ),
    );
    const link = (): Element | null =>
      fixture.nativeElement.querySelector('[data-ledger-export-codes]');
    const click = async (): Promise<void> => {
      button(fixture).click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(button(fixture).disabled).toBe(false);
        expect(fixture.nativeElement.querySelector('[data-ledger-export-error]')).not.toBeNull();
      });
    };

    await click();
    expect(link()?.getAttribute('href')).toBe('/finance/codes-comptables');

    code = 'accounting.ledger_export.unknown_vat_rate';
    await click();
    expect(link()).toBeNull();
  });
});
