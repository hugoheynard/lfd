import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  FolieEventLedgerEntityView,
  FolieEventLedgerSettings,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  businessAccount,
  ledgerEntity,
  ledgerFile,
  ledgerSettings,
  notifyDouble,
  permissions,
  refusal,
  settle,
} from '../__tests__/fixtures';
import { JournalStore } from '../data/journal.store';
import { LedgerService } from '../data/ledger.service';
import { FiscalExportCard } from '../fiscal-export-card/fiscal-export-card';
import { LedgerSettingsPanel } from '../ledger-settings-panel/ledger-settings-panel';
import { OpenAccountPanel } from '../open-account-panel/open-account-panel';
import { JournalCompany } from './journal-company';

const WRITE: readonly StaffPermission[] = ['folie_event_fiscal:read', 'folie_event_fiscal:write'];

interface Scene {
  readonly entity?: FolieEventLedgerEntityView;
  readonly settings?: FolieEventLedgerSettings | null;
  readonly granted?: readonly StaffPermission[];
  readonly closedWith?: true;
}

async function render(scene: Scene = {}) {
  const { entity = ledgerEntity('le_1'), granted = WRITE, closedWith } = scene;
  const held = scene.settings === undefined ? ledgerSettings() : scene.settings;
  /** Après un fichier, plus rien n'attend et le fichier est dans la liste. */
  const entities = vi.fn(async () => [
    ledgerEntity('le_1', { ready: [], exports: [ledgerFile('0001')] }),
  ]);
  const settings = vi.fn(async (_id: string) => held);
  const businessAccounts = vi.fn(async (_id: string) => [businessAccount('552100554')]);
  const generate = vi.fn(async (_id: string, _key: string) => '0001');
  const file = vi.fn(async (_id: string) => new Blob(['x']));
  const fiscalExport = vi.fn(async (_id: string, _from: string, _to: string) => new Blob(['x']));
  const open = vi.fn(() => ({ closed: Promise.resolve(closedWith) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      JournalStore,
      permissions(...granted),
      {
        provide: LedgerService,
        useValue: { entities, settings, businessAccounts, generate, file, fiscalExport },
      },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(JournalCompany);
  fixture.componentRef.setInput('entity', entity);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;
  const sheet = fixture.componentInstance;
  const fiscalCard = () =>
    fixture.debugElement.query(By.directive(FiscalExportCard))
      .componentInstance as FiscalExportCard;
  return {
    sheet,
    root,
    text,
    redraw,
    entities,
    settings,
    generate,
    file,
    fiscalExport,
    fiscalCard,
    open,
    notify,
  };
}

describe('JournalCompany', () => {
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

  it('génère, relit la page et télécharge aussitôt', async () => {
    const { sheet, generate, file, entities, notify } = await render();
    await sheet.generate();
    expect(generate).toHaveBeenCalledExactlyOnceWith('le_1', expect.any(String));
    expect(entities).toHaveBeenCalledOnce();
    expect(file).toHaveBeenCalledExactlyOnceWith('0001');
    expect(saved).toEqual([ledgerFile('0001').fileName]);
    expect(notify.success).toHaveBeenCalledOnce();
  });

  it('un double clic ne part qu’une fois', async () => {
    const { sheet, generate } = await render();
    await Promise.all([sheet.generate(), sheet.generate()]);
    expect(generate).toHaveBeenCalledOnce();
    expect(saved).toHaveLength(1);
  });

  it('un refus se lit dans les mots du serveur, et le réessai garde la même clé', async () => {
    const { sheet, generate, text, redraw } = await render();
    generate.mockRejectedValueOnce(refusal('Aucune pièce n’attend le journal.'));
    await sheet.generate();
    await redraw();
    expect(text('[data-refusal]')).toContain('Aucune pièce n’attend le journal.');
    await sheet.generate();
    await redraw();
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1]?.[1]).toBe(generate.mock.calls[0]?.[1]);
    expect(text('[data-refusal]')).toBeNull();
  });

  it('un téléchargement qui échoue après la génération dit où est le fichier', async () => {
    const { sheet, generate, file, text, redraw, notify } = await render();
    file.mockRejectedValueOnce(refusal('Stockage injoignable.'));
    await sheet.generate();
    await redraw();
    expect(text('[data-refusal]')).toContain('Stockage injoignable.');
    expect(text('[data-refusal]')).toContain('Il reste dans « Fichiers générés »');
    expect(notify.success).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
    await sheet.download(ledgerFile('0001'));
    expect(saved).toEqual([ledgerFile('0001').fileName]);
    expect(generate).toHaveBeenCalledOnce();
  });

  it('une relecture qui échoue après la génération le dit, et bloque un second fichier', async () => {
    const { sheet, generate, entities, root, text, redraw } = await render();
    entities.mockRejectedValueOnce(refusal('Panne.'));
    await sheet.generate();
    await redraw();
    expect(text('[data-stale]')).toContain('Un fichier généré est gardé');
    await sheet.generate();
    expect(generate).toHaveBeenCalledOnce();
    root.querySelector<HTMLButtonElement>('[data-refresh]')?.click();
    await redraw();
    expect(text('[data-stale]')).toBeNull();
  });

  it('sans réglages, commence par « Réglez le journal » et ne génère rien', async () => {
    const { sheet, generate, text } = await render({ settings: null });
    expect(text('[data-settings-title]')).toContain('Réglez le journal de Société le_1');
    expect(text('[data-open-settings]')).toContain('Régler le journal');
    await sheet.generate();
    expect(generate).not.toHaveBeenCalled();
  });

  it('en lecture seule, la page se lit et le dit ; rien ne s’écrit', async () => {
    const { sheet, generate, root, text } = await render({ granted: ['folie_event_fiscal:read'] });
    expect(text('[data-read-only]')).toContain('droit d’écriture');
    expect(text('[data-open-settings]')).toContain('Voir les réglages');
    expect(root.querySelector('[data-generate]')).toBeNull();
    expect(root.querySelector('[data-open-account]')).toBeNull();
    await sheet.generate();
    expect(generate).not.toHaveBeenCalled();
  });

  it('l’export fiscal reste ouvert en lecture seule, journal non réglé', async () => {
    const { root, redraw, fiscalCard, fiscalExport } = await render({
      settings: null,
      granted: ['folie_event_fiscal:read'],
    });
    fiscalCard().from.set('2030-01-01');
    fiscalCard().to.set('2030-01-31');
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-fiscal-export]')?.click();
    await redraw();
    expect(fiscalExport).toHaveBeenCalledExactlyOnceWith('le_1', '2030-01-01', '2030-01-31');
    expect(saved).toEqual(['folie-event-ventes-2030-01-01-2030-01-31.csv']);
  });

  it('les panneaux reçoivent la société, et la page n’est relue que si quelque chose a changé', async () => {
    const kept = await render();
    await kept.sheet.openSettings();
    expect(kept.open).toHaveBeenCalledExactlyOnceWith(LedgerSettingsPanel, {
      data: {
        legalEntityId: 'le_1',
        companyName: 'Société le_1',
        settings: ledgerSettings(),
        canWrite: true,
      },
    });
    expect(kept.entities).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const changed = await render({ closedWith: true });
    await changed.sheet.openAccount(businessAccount('552100554'));
    expect(changed.open).toHaveBeenCalledExactlyOnceWith(OpenAccountPanel, {
      data: { legalEntityId: 'le_1', account: businessAccount('552100554') },
    });
    expect(changed.entities).toHaveBeenCalledOnce();
    expect(changed.settings).toHaveBeenCalledTimes(2);
  });

  it('un chargement qui échoue se réessaie', async () => {
    const { sheet, settings, root, text, redraw } = await render();
    settings.mockRejectedValueOnce(refusal('Panne.'));
    await sheet.load();
    await redraw();
    expect(text('fold-empty-state')).toContain('Panne.');
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(text('[data-settings-title]')).toContain('Journal de Société le_1');
  });
});
