import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type {
  CreateManualInvoiceArticlePayload,
  ManualInvoiceArticleView,
  ReviseManualInvoiceArticlePayload,
} from '@lfd/backoffice-contracts';

import { NotifyService } from '../../../notify.service';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';
import { ArticlePanel, type ArticlePanelData } from './article-panel';

/**
 * Un article neuf part avec son code ; un article modifié garde le sien ; les
 * taux sont ceux de l'activité ; un refus reste dans le panneau.
 */

const ACTIVITIES: ArticlePanelData['activities'] = [
  {
    id: 'act',
    name: 'BTOB - ventes PF',
    accounts: [
      { ratePercent: 5.5, effectiveFrom: '2000-01-01', account: '701100' },
      { ratePercent: 20, effectiveFrom: '2000-01-01', account: '701200' },
    ],
  },
];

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
  created: CreateManualInvoiceArticlePayload[] = [];
  revised: { id: string; payload: ReviseManualInvoiceArticlePayload }[] = [];
  refuse: (() => unknown) | null = null;

  createArticle(payload: CreateManualInvoiceArticlePayload): Promise<void> {
    if (this.refuse !== null) {
      return Promise.reject(this.refuse());
    }
    this.created.push(payload);
    return Promise.resolve();
  }

  reviseArticle(id: string, payload: ReviseManualInvoiceArticlePayload): Promise<void> {
    this.revised.push({ id, payload });
    return Promise.resolve();
  }
}

async function render(api: FakeApi, article: ManualInvoiceArticleView | null) {
  const closed: (boolean | undefined)[] = [];
  TestBed.configureTestingModule({
    imports: [ArticlePanel],
    providers: [
      { provide: ManualInvoicingReferencesService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: new FoldPanelRef<boolean>(1, (r) => closed.push(r)) },
    ],
  });
  const fixture = TestBed.createComponent(ArticlePanel);
  fixture.componentRef.setInput('data', {
    article,
    activities: ACTIVITIES,
  } satisfies ArticlePanelData);
  await settle(fixture);
  return { fixture, closed };
}

async function settle(fixture: ComponentFixture<ArticlePanel>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function save(fixture: ComponentFixture<ArticlePanel>): HTMLButtonElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
    '[data-article-save]',
  );
}

describe('ArticlePanel', () => {
  it('crée un article avec son code, son prix en millicentimes et un taux de l’activité', async () => {
    const api = new FakeApi();
    const { fixture, closed } = await render(api, null);
    const [code, label, price] = fixture.debugElement.queryAll(By.css('fold-input'));
    code?.triggerEventHandler('valueChange', 'PF-CAF');
    label?.triggerEventHandler('valueChange', 'Café');
    price?.triggerEventHandler('valueChange', '1,23456');
    const [, activity, rate] = fixture.debugElement.queryAll(By.css('fold-listbox'));
    activity?.triggerEventHandler('valueChange', 'act');
    await settle(fixture);
    const options = (
      rate?.componentInstance as { options: () => readonly { value: number }[] }
    ).options();
    expect(options.map((option) => option.value)).toEqual([5.5, 20]);
    rate?.triggerEventHandler('valueChange', 20);
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);

    expect(api.created).toEqual([
      {
        code: 'PF-CAF',
        label: 'Café',
        unitCode: 'H87',
        defaultUnitPriceMillicents: 123_456,
        vatRatePercent: 20,
        activityId: 'act',
      },
    ]);
    expect(closed).toEqual([true]);
  });

  it('modifie un article sans toucher à son code', async () => {
    const api = new FakeApi();
    const { fixture } = await render(api, ARTICLE);
    fixture.debugElement
      .queryAll(By.css('fold-input'))[1]
      ?.triggerEventHandler('valueChange', 'Brioche tressée');
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);

    expect(api.revised).toEqual([
      {
        id: 'a1',
        payload: {
          label: 'Brioche tressée',
          unitCode: 'H87',
          defaultUnitPriceMillicents: 350_000,
          vatRatePercent: 5.5,
          activityId: 'act',
        },
      },
    ]);
  });

  it('garde le refus du serveur dans le panneau', async () => {
    const api = new FakeApi();
    api.refuse = () =>
      new HttpErrorResponse({ status: 409, error: { message: 'Le code PF-CAF est déjà pris.' } });
    const { fixture, closed } = await render(api, null);
    const [code, label, price] = fixture.debugElement.queryAll(By.css('fold-input'));
    code?.triggerEventHandler('valueChange', 'PF-CAF');
    label?.triggerEventHandler('valueChange', 'Café');
    price?.triggerEventHandler('valueChange', '1');
    const [, activity, rate] = fixture.debugElement.queryAll(By.css('fold-listbox'));
    activity?.triggerEventHandler('valueChange', 'act');
    rate?.triggerEventHandler('valueChange', 20);
    await settle(fixture);
    save(fixture)?.click();
    await settle(fixture);

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-article-error]')?.textContent,
    ).toContain('Le code PF-CAF est déjà pris.');
    expect(closed).toEqual([]);
  });
});
