import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  LEDGER_EXPORT_MISSING_CODES,
  type GenerateLedgerExportPayload,
  type LedgerExportEntityView,
  type LedgerExportFileView,
  type LedgerExportsView,
} from '@lfd/backoffice-contracts';
import { FoldListboxComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { LedgerExportsService } from '../../ledger-exports.service';
import { LedgerExportBar } from './ledger-export-bar';

/**
 * Ce que la barre tient : un clic génère puis télécharge, sans mois ni
 * confirmation ; le premier fichier d'une société demande où il s'arrête ; une
 * pièce retenue se nomme avec sa raison ; un fichier gardé se retélécharge.
 */

const entity = (patch: Partial<LedgerExportEntityView> = {}): LedgerExportEntityView => ({
  legalEntityId: 'le1',
  name: 'La Folie Douce',
  readyCount: 2,
  blocked: [],
  startChoices: null,
  ...patch,
});

const FILE: LedgerExportFileView = {
  id: 'ex1',
  reference: 'VE3-2026-0001',
  fileName: 'VE3-2026-0001_FA-1_FA-2.csv',
  entityName: 'La Folie Douce',
  createdAt: '2026-12-17T10:00:00.000Z',
  byName: 'Jeanne Martin',
  pieceCount: 2,
  netTtcCents: 1_000,
  firstNumber: 'FA-1',
  lastNumber: 'FA-2',
};

class Api {
  readonly generated: { readonly payload: GenerateLedgerExportPayload; readonly key: string }[] =
    [];
  readonly downloaded: string[] = [];
  refusal: HttpErrorResponse | null = null;

  constructor(private view: LedgerExportsView) {}

  list(): Promise<LedgerExportsView> {
    return Promise.resolve(this.view);
  }

  generate(payload: GenerateLedgerExportPayload, key: string): Promise<string> {
    this.generated.push({ payload, key });
    if (this.refusal !== null) return Promise.reject(this.refusal);
    this.view = { entities: [entity({ readyCount: 0 })], files: [FILE] };
    return Promise.resolve(FILE.id);
  }

  file(id: string): Promise<Blob> {
    this.downloaded.push(id);
    return Promise.resolve(new Blob(['x']));
  }
}

async function mount(api: Api, canWrite = true): Promise<ComponentFixture<LedgerExportBar>> {
  TestBed.configureTestingModule({
    imports: [LedgerExportBar],
    providers: [
      provideRouter([]),
      { provide: LedgerExportsService, useValue: api },
      { provide: PermissionsStore, useValue: { can: () => canWrite } },
    ],
  });
  const fixture = TestBed.createComponent(LedgerExportBar);
  await fixture.whenStable();
  return fixture;
}

const element = (fixture: ComponentFixture<LedgerExportBar>, selector: string): HTMLElement => {
  const found: unknown = fixture.nativeElement.querySelector(selector);
  if (!(found instanceof HTMLElement)) throw new Error(`${selector} absent`);
  return found;
};
const button = (
  fixture: ComponentFixture<LedgerExportBar>,
  selector = '[data-ledger-export]',
): HTMLButtonElement => {
  const found = element(fixture, selector);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`${selector} n’est pas un bouton`);
  return found;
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

  it('génère puis télécharge en un clic, et montre le fichier dans l’historique', async () => {
    const api = new Api({ entities: [entity()], files: [] });
    const fixture = await mount(api);
    expect(element(fixture, '[data-ledger-export-status]').textContent).toBe('2 pièces à exporter');

    button(fixture).click();
    await fixture.whenStable();

    expect(api.generated.map(({ payload }) => payload)).toEqual([{ legalEntityId: 'le1' }]);
    expect(saved).toEqual([FILE.fileName]);
    expect(fixture.nativeElement.textContent).toContain(FILE.fileName);
    expect(button(fixture).disabled).toBe(true);
    expect(element(fixture, '[data-ledger-export-status]').textContent).toBe('rien à exporter');
  });

  it('retélécharge un fichier de l’historique sans rien générer', async () => {
    const api = new Api({ entities: [entity({ readyCount: 0 })], files: [FILE] });
    const fixture = await mount(api);

    button(fixture, '[data-ledger-export-files]').click();
    await fixture.whenStable();
    button(fixture, '[data-ledger-file="ex1"]').click();
    await fixture.whenStable();

    expect(api.downloaded).toEqual(['ex1']);
    expect(api.generated).toEqual([]);
    expect(saved).toEqual([FILE.fileName]);
  });

  it('demande où s’arrête le premier fichier d’une société', async () => {
    const api = new Api({
      entities: [entity({ startChoices: ['FA-1', 'FA-2', 'FA-3'] })],
      files: [],
    });
    const fixture = await mount(api);
    expect(button(fixture).disabled).toBe(true);

    fixture.debugElement
      .query(By.directive(FoldListboxComponent))
      .triggerEventHandler('selectionChange', 'FA-2');
    await fixture.whenStable();
    button(fixture).click();
    await fixture.whenStable();

    expect(api.generated.map(({ payload }) => payload)).toEqual([
      { legalEntityId: 'le1', upTo: 'FA-2' },
    ]);
  });

  // Régression : un code oublié laissait partir les autres pièces, en deux fichiers.
  it('bloque l’export tant qu’un code manque, et mène aux codes comptables', async () => {
    const api = new Api({
      entities: [
        entity({
          blocked: [
            {
              number: 'FA-7',
              code: LEDGER_EXPORT_MISSING_CODES,
              message: '« X » n’a pas de code.',
            },
            {
              number: 'FA-8',
              code: LEDGER_EXPORT_MISSING_CODES,
              message: '« X » n’a pas de code.',
            },
          ],
        }),
      ],
      files: [],
    });
    const fixture = await mount(api);

    expect(element(fixture, '[data-ledger-export-blocked]').textContent).toContain(
      'FA-7, FA-8 — « X » n’a pas de code.',
    );
    expect(element(fixture, '[data-ledger-export-codes]').getAttribute('href')).toBe(
      '/finance/codes-comptables',
    );
    expect(element(fixture, '[data-ledger-export-blocked]').textContent).toContain(
      "Créer d'abord les codes comptables",
    );
    expect(button(fixture).disabled).toBe(true);
  });

  it('laisse partir le reste quand une pièce est retenue pour une autre raison', async () => {
    const blocked = [
      { number: 'FA-7', code: 'accounting.ledger_export.unknown_vat_rate', message: 'Taux.' },
    ];
    const fixture = await mount(new Api({ entities: [entity({ blocked })], files: [] }));

    expect(element(fixture, '[data-ledger-export-blocked]').textContent).toContain(
      'Ces pièces restent à exporter',
    );
    expect(button(fixture).disabled).toBe(false);
  });

  it('ne choisit pas une société à la place du staff quand il y en a deux', async () => {
    const fixture = await mount(
      new Api({
        entities: [entity(), entity({ legalEntityId: 'le2', name: 'Autre', readyCount: 1 })],
        files: [],
      }),
    );
    expect(button(fixture).disabled).toBe(true);
    expect(element(fixture, '[data-ledger-export-status]').textContent).toBe(
      'La Folie Douce : 2 pièces à exporter · Autre : 1 pièce à exporter',
    );
  });

  it('affiche le refus du serveur, et réessaie sous la même clé', async () => {
    const api = new Api({ entities: [entity()], files: [] });
    api.refusal = new HttpErrorResponse({ status: 409, error: { message: 'Recharger la page.' } });
    const fixture = await mount(api);

    button(fixture).click();
    await fixture.whenStable();
    expect(element(fixture, '[data-ledger-export-error]').textContent).toContain(
      'Recharger la page.',
    );
    button(fixture).click();
    await fixture.whenStable();

    expect(api.generated).toHaveLength(2);
    expect(api.generated[0]?.key).toBe(api.generated[1]?.key);
  });

  it('dit combien de factures à des particuliers sont écartées', async () => {
    const fixture = await mount(
      new Api({ entities: [entity({ retailInvoicesSetAside: 3 })], files: [] }),
    );
    expect(element(fixture, '[data-ledger-export-set-aside]').textContent).toBe(
      '3 factures (avoirs compris) à des particuliers sont écartées : leurs ventes sont déjà dans l’export.',
    );
  });

  it.each([{}, { retailInvoicesSetAside: 0 }])(
    'ne dit rien des factures écartées quand il n’y en a pas (%o)',
    async (patch) => {
      const fixture = await mount(new Api({ entities: [entity(patch)], files: [] }));
      expect(fixture.nativeElement.querySelector('[data-ledger-export-set-aside]')).toBeNull();
    },
  );

  it('prévient quand un fichier vient d’être généré', async () => {
    const fixture = await mount(new Api({ entities: [entity()], files: [] }));
    let generated = 0;
    fixture.componentInstance.generated.subscribe(() => (generated += 1));
    button(fixture).click();
    await fixture.whenStable();
    expect(generated).toBe(1);
  });

  it('grise le bouton sans le droit d’écriture', async () => {
    const fixture = await mount(new Api({ entities: [entity()], files: [] }), false);
    expect(button(fixture).disabled).toBe(true);
  });
});
