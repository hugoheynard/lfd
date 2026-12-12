import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { ManualInvoiceArticleView, StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ArticlesPage } from './articles-page';

/**
 * Les quatre états ; un archivé se restaure, un proposé s'archive, par
 * intention ; sans `manual_invoices:write`, aucun geste.
 */

const ARTICLE: ManualInvoiceArticleView = {
  id: 'a1',
  code: 'PF-BRI',
  label: 'Brioche',
  unitCode: 'H87',
  defaultUnitPriceMillicents: 350_000,
  vatRatePercent: 5.5,
  activityId: 'act',
  archivedAt: null,
};

class FakeApi {
  rows: readonly ManualInvoiceArticleView[] = [ARTICLE];
  archived: string[] = [];
  withArchived: boolean[] = [];
  refuse: (() => unknown) | null = null;

  articles(withArchived: boolean): Promise<{ articles: readonly ManualInvoiceArticleView[] }> {
    this.withArchived.push(withArchived);
    return this.refuse === null
      ? Promise.resolve({ articles: this.rows })
      : Promise.reject(this.refuse());
  }

  activities(): Promise<unknown> {
    return Promise.resolve({ activities: [{ id: 'act', name: 'BTOB - ventes PF', accounts: [] }] });
  }

  archiveArticle(id: string, key: string): Promise<void> {
    this.archived.push(`${id}:${key === '' ? 'sans clé' : 'clé'}`);
    return Promise.resolve();
  }
}

async function render(
  api: FakeApi,
  granted: readonly StaffPermission[],
): Promise<ComponentFixture<ArticlesPage>> {
  TestBed.configureTestingModule({
    imports: [ArticlesPage],
    providers: [
      { provide: ManualInvoicingReferencesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: FoldPanelHostService,
        useValue: { open: () => ({ closed: Promise.resolve(false) }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(ArticlesPage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<ArticlesPage>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  fixture.detectChanges();
}

const text = (fixture: ComponentFixture<ArticlesPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

function button(
  fixture: ComponentFixture<ArticlesPage>,
  label: string,
): HTMLButtonElement | undefined {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
  ).find((b) => b.textContent?.trim() === label);
}

describe('ArticlesPage', () => {
  it('liste les articles avec le nom de leur activité', async () => {
    const fixture = await render(new FakeApi(), ['manual_invoices:read', 'company_finance:read']);
    expect(text(fixture)).toContain('PF-BRI');
    expect(text(fixture)).toContain('BTOB - ventes PF');
    expect(button(fixture, 'Archiver')).toBeUndefined();
    expect(text(fixture)).not.toContain('Nouvel article');
  });

  it('archive par intention, puis relit', async () => {
    const api = new FakeApi();
    const fixture = await render(api, ['manual_invoices:read', 'manual_invoices:write']);
    button(fixture, 'Archiver')?.click();
    await settle(fixture);
    expect(api.archived).toEqual(['a1:clé']);
    expect(api.withArchived).toEqual([false, false]);
  });

  it('montre les archivés sur demande', async () => {
    const api = new FakeApi();
    const fixture = await render(api, ['manual_invoices:read']);
    fixture.debugElement.query(By.css('fold-checkbox')).triggerEventHandler('checkedChange', true);
    await settle(fixture);
    expect(api.withArchived.at(-1)).toBe(true);
  });

  it('dit le vide, et l’erreur sans inviter à créer', async () => {
    const empty = new FakeApi();
    empty.rows = [];
    expect(text(await render(empty, ['manual_invoices:read']))).toContain('Aucun article');

    TestBed.resetTestingModule();
    const broken = new FakeApi();
    broken.refuse = () => new HttpErrorResponse({ status: 500 });
    const fixture = await render(broken, ['manual_invoices:read', 'manual_invoices:write']);
    expect(text(fixture)).toContain('Impossible de lire les articles');
    expect(text(fixture)).not.toContain('Nouvel article');
  });
});
