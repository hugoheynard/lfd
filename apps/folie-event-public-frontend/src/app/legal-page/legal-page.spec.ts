import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { FolieEventLegalVersionView } from '@lfd/folie-event-contracts';
import { describe, expect, it } from 'vitest';

import { LegalPage } from './legal-page';

const TEXT: FolieEventLegalVersionView = {
  versionId: 'v1',
  number: 3,
  publishedAt: '2030-01-05T09:00:00.000Z',
  sellerName: 'La Folie Douce Les Arcs',
  superseded: false,
  title: { fr: 'Conditions générales de vente' },
  articles: [{ heading: { fr: 'Objet' }, body: { fr: 'Le texte.' } }],
};

function render(inputs: Readonly<Record<string, string>>) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(LegalPage);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  TestBed.tick();
  const root = fixture.nativeElement as HTMLElement;
  return { http: TestBed.inject(HttpTestingController), root, fixture };
}

describe('LegalPage', () => {
  it('lit la version d’un achat, et dit quand elle a été remplacée', async () => {
    const { http, root, fixture } = render({ versionId: 'v1' });
    http
      .expectOne('/api/lfd/folie-event/public/legal/published/v1')
      .flush({ ...TEXT, superseded: true });
    await fixture.whenStable();
    expect(root.querySelector('h1')?.textContent).toContain('Conditions générales de vente');
    expect(root.textContent).toContain('La Folie Douce Les Arcs');
    expect(root.textContent).toContain('Version 3');
    expect(root.querySelector('[data-superseded]')).not.toBeNull();
  });

  it('un texte du site pas encore publié le dit, sans parler de panne', async () => {
    const { http, root, fixture } = render({ kind: 'privacy' });
    http
      .expectOne('/api/lfd/folie-event/public/legal/site/privacy')
      .flush(null, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(root.textContent).toContain('pas encore en ligne');
  });
});
