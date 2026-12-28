import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  FolieEventLegalTextsView,
  FolieEventLegalTextView,
  WriteFolieEventLegalTextPayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { LegalService, type LegalTarget } from '../data/legal.service';
import { LegalTextPage } from './legal-text-page';

const CGV: FolieEventLegalTextView = {
  kind: 'sales_terms',
  company: { id: 'arcs', name: 'La Folie Douce Les Arcs' },
  draft: {
    title: { fr: 'CGV' },
    articles: [
      { heading: { fr: 'Objet' }, body: { fr: 'Un' } },
      { heading: { fr: 'Prix' }, body: { fr: 'Deux' } },
    ],
  },
  version: 3,
  published: {
    versionId: 'v1',
    number: 1,
    publishedAt: '2030-01-05T09:00:00.000Z',
    publishedByName: 'Marie Blanc',
  },
  unpublishedChanges: true,
};
const PRIVACY: FolieEventLegalTextView = {
  kind: 'privacy',
  company: null,
  draft: null,
  version: 0,
  published: null,
  unpublishedChanges: false,
};

async function render(
  inputs: Readonly<Record<string, string>>,
  view: Partial<FolieEventLegalTextsView> = {},
) {
  TestBed.resetTestingModule();
  const list = vi.fn(async () => ({ texts: [CGV, PRIVACY], canWriteSiteTexts: true, ...view }));
  const write = vi.fn(
    async (_target: LegalTarget, _payload: WriteFolieEventLegalTextPayload) => undefined,
  );
  const publish = vi.fn(async (_target: LegalTarget, _version: number) => undefined);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      notifyDouble().provider,
      permissions('folie_event_legal:write'),
      { provide: LegalService, useValue: { list, write, publish } },
    ],
  });
  const fixture = TestBed.createComponent(LegalTextPage);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const refresh = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await refresh();
  const root = fixture.nativeElement as HTMLElement;
  return { page: fixture.componentInstance, root, write, publish, refresh };
}

describe('LegalTextPage', () => {
  it('range les articles, enregistre le brouillon entier, sans publier', async () => {
    const { page, write, publish, root } = await render({ companyId: 'arcs' });
    expect(root.querySelector('[data-online]')?.textContent).toContain('publiée par Marie Blanc');
    page.moveArticle(1, -1);
    page.setArticle(0, { body: { fr: 'Trois', en: '' } });
    expect(page.canPublish()).toBe(false);
    await page.save();
    expect(write).toHaveBeenCalledExactlyOnceWith(
      { kind: 'sales_terms', companyId: 'arcs' },
      {
        version: 3,
        title: { fr: 'CGV' },
        articles: [
          { heading: { fr: 'Prix' }, body: { fr: 'Trois' } },
          { heading: { fr: 'Objet' }, body: { fr: 'Un' } },
        ],
      },
    );
    expect(publish).not.toHaveBeenCalled();
  });

  it('publier demande une confirmation, et le brouillon enregistré', async () => {
    const { root, publish, refresh } = await render({ companyId: 'arcs' });
    root.querySelector<HTMLElement>('[data-publish]')?.click();
    await refresh();
    expect(publish).not.toHaveBeenCalled();
    const confirm = [...root.querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === 'Publier' && !button.matches('[data-publish]'),
    );
    confirm[0]?.click();
    await refresh();
    expect(publish).toHaveBeenCalledExactlyOnceWith({ kind: 'sales_terms', companyId: 'arcs' }, 3);
  });

  it('un refus reste sous les yeux, la saisie avec', async () => {
    const { page, root, write, refresh } = await render({ companyId: 'arcs' });
    write.mockRejectedValueOnce(refusal('Rechargez la page.'));
    page.addArticle();
    await page.save();
    await refresh();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Rechargez la page.');
    expect(page.draft().articles).toHaveLength(3);
    expect(page.canLeave()).toBe(false);
    expect(page.canLeave()).toBe(true);
  });

  it('un texte du site ne s’écrit qu’en gérant toutes les sociétés', async () => {
    const site = await render({ kind: 'privacy' });
    expect(site.page.draft().title.fr).toBe('Politique de confidentialité');
    expect(site.root.querySelector('[data-save]')).not.toBeNull();
    const reserved = await render({ kind: 'privacy' }, { canWriteSiteTexts: false });
    expect(reserved.root.querySelector('[data-reserved]')).not.toBeNull();
    expect(reserved.root.querySelector('[data-save]')).toBeNull();
  });
});
