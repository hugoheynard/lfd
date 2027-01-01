import { TestBed } from '@angular/core/testing';
import type {
  CorrectFolieEventThemePayload,
  DeclareFolieEventThemePayload,
  FolieEventCompanyView,
  FolieEventThemeView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, notifyDouble, refusal, theme } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { ThemePanel } from './theme-panel';

async function render(
  held: FolieEventThemeView | null,
  companies: readonly FolieEventCompanyView[] = [company('le_1')],
  canWrite = true,
) {
  const declareTheme = vi.fn(async (_payload: DeclareFolieEventThemePayload, _key: string) => ({
    id: 't_new',
  }));
  const correctTheme = vi.fn(
    async (_id: string, _payload: CorrectFolieEventThemePayload) => undefined,
  );
  const moveTheme = vi.fn(async (_id: string, _to: string, _version: number) => undefined);
  const duplicateTheme = vi.fn(async (_id: string, _company: string, _key: string) => ({
    id: 't_copy',
  }));
  const close = vi.fn();
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      {
        provide: ProgrammeService,
        useValue: { declareTheme, correctTheme, moveTheme, duplicateTheme },
      },
    ],
  });
  const fixture = TestBed.createComponent(ThemePanel);
  fixture.componentRef.setInput('data', { held, companies, canWrite });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    panel: fixture.componentInstance,
    root,
    declareTheme,
    correctTheme,
    moveTheme,
    duplicateTheme,
    close,
  };
}

describe('ThemePanel', () => {
  it('une fiche neuve prend la seule société en service, et attend un nom', async () => {
    const { panel } = await render(null, [company('le_1'), company('le_old', true)]);
    expect(panel.draft().legalEntityId).toBe('le_1');
    expect(panel.canSubmit()).toBe(false);
    panel.set({ name: '  ' });
    expect(panel.canSubmit()).toBe(false);
    panel.set({ name: 'Disco' });
    expect(panel.canSubmit()).toBe(true);
  });

  it('déclare sous une clé d’intention, le texte vide effacé', async () => {
    const { panel, declareTheme, close } = await render(null);
    panel.set({ name: ' Disco ', text: { fr: ' ', en: '' } });
    await panel.submit();
    expect(declareTheme).toHaveBeenCalledExactlyOnceWith(
      { legalEntityId: 'le_1', name: 'Disco', posterUrl: null, posterColor: null, text: null },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('corrige une fiche tenue sous sa version, seulement si elle a changé', async () => {
    const { panel, correctTheme } = await render(theme('t_1'));
    expect(panel.canSubmit()).toBe(false);
    panel.set({ posterUrl: null });
    await panel.submit();
    expect(correctTheme).toHaveBeenCalledExactlyOnceWith('t_1', {
      version: 2,
      name: 'Thème t_1',
      posterUrl: null,
      posterColor: null,
      text: { fr: 'Texte t_1' },
    });
  });

  it('archivé ou sans droit, rien ne s’enregistre ; il s’archive sous sa version', async () => {
    const archived = { ...theme('t_1'), status: 'archived' as const };
    expect((await render(archived)).panel.canSubmit()).toBe(false);
    TestBed.resetTestingModule();
    const readOnly = await render(theme('t_1'), [company('le_1')], false);
    readOnly.panel.set({ name: 'Autre' });
    expect(readOnly.panel.canSubmit()).toBe(false);
    TestBed.resetTestingModule();
    const { panel, moveTheme } = await render(theme('t_1'));
    await panel.move('archive');
    expect(moveTheme).toHaveBeenCalledExactlyOnceWith('t_1', 'archive', 2);
  });

  it('se copie vers une autre société, et seulement une fois choisie', async () => {
    const { panel, duplicateTheme } = await render(theme('t_1'), [
      company('le_1'),
      company('le_2'),
    ]);
    await panel.copy();
    expect(duplicateTheme).not.toHaveBeenCalled();
    panel.copyTo.set('le_2');
    await panel.copy();
    expect(duplicateTheme).toHaveBeenCalledExactlyOnceWith('t_1', 'le_2', expect.any(String));
  });

  it('un refus reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, correctTheme, close } = await render(theme('t_1'));
    correctTheme.mockRejectedValueOnce(refusal('Ce nom est déjà pris.'));
    panel.set({ name: 'Doublon' });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Ce nom est déjà pris.');
    expect(panel.draft().name).toBe('Doublon');
    expect(close).not.toHaveBeenCalled();
  });
});
