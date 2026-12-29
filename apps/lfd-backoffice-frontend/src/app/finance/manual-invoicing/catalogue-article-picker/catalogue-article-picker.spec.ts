import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { BillableArticleView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { BillableArticlesService } from '../billable-articles.service';
import { CatalogueArticlePicker } from './catalogue-article-picker';

const CROISSANT: BillableArticleView = {
  source: 'folie_coffee',
  reference: 'VIE-001-1',
  label: 'Croissant',
  unitCode: 'H87',
  vatRatePercent: 5.5,
};

describe('CatalogueArticlePicker', () => {
  it('cherche pour l’acheteur, rend l’article choisi, et l’efface', async () => {
    const asked: unknown[] = [];
    TestBed.configureTestingModule({
      imports: [CatalogueArticlePicker],
      providers: [
        {
          provide: BillableArticlesService,
          useValue: {
            search: (...args: unknown[]) => {
              asked.push(args);
              return Promise.resolve({ articles: [CROISSANT] });
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(CatalogueArticlePicker);
    fixture.componentRef.setInput('buyer', { kind: 'company', companyId: 'c1' });
    const picked: BillableArticleView[] = [];
    let cleared = 0;
    fixture.componentInstance.picked.subscribe((article) => picked.push(article));
    fixture.componentInstance.cleared.subscribe(() => (cleared += 1));
    fixture.detectChanges();
    const field = fixture.debugElement.query(By.css('fold-combobox'));

    field.triggerEventHandler('searchChange', 'crois');
    await new Promise((resolve) => setTimeout(resolve));
    expect(asked).toEqual([[{ kind: 'company', companyId: 'c1' }, 'crois']]);
    fixture.detectChanges();
    const { options } = field.componentInstance as { options: () => { label: string }[] };
    expect(options().map(({ label }) => label)).toEqual([
      'Croissant — VIE-001-1 (La Folie Coffee)',
    ]);
    field.triggerEventHandler('valueChange', 'VIE-001-1');
    expect(picked).toEqual([CROISSANT]);

    fixture.componentRef.setInput('reference', 'VIE-001-1');
    field.triggerEventHandler('valueChange', null);
    expect(cleared).toBe(1);
  });
});
