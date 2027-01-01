import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type {
  FolieEventPublicEventSummaryView,
  FolieEventTeaserSaleView,
} from '@lfd/folie-event-contracts';

import type { HomeReading } from '../event.views';
import { HomePage } from './home-page';

const SALES_URL = '/api/lfd/folie-event/public/event-sales';
const STARTS = new Date(Date.now() + 86_400_000).toISOString();

const evening = (slug: string): FolieEventPublicEventSummaryView => ({
  slug,
  title: { fr: `Soirée ${slug}` },
  posterUrl: null,
  posterColor: null,
  startsAt: STARTS,
  venue: { name: 'La Terrasse', city: 'Bourg' },
});
const programme = (...slugs: string[]): HomeReading => ({
  kind: 'programme',
  events: slugs.map(evening),
});
const sale = (
  slug: string,
  over: Partial<FolieEventTeaserSaleView> = {},
): FolieEventTeaserSaleView => ({
  slug,
  state: 'open',
  fromPriceCents: 2000,
  mayCostMore: false,
  ...over,
});

async function open(reading: HomeReading, sales?: readonly FolieEventTeaserSaleView[]) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(HomePage);
  fixture.componentRef.setInput('programme', reading);
  fixture.detectChanges();
  TestBed.tick();
  const http = TestBed.inject(HttpTestingController);
  if (sales !== undefined) {
    http.expectOne(SALES_URL).flush(sales);
    await fixture.whenStable();
  }
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, http, host, cards: [...host.querySelectorAll('app-event-ticket')] };
}

describe("l'accueil", () => {
  it('lit tous les prix en une fois, et dit ce que chaque soirée vend', async () => {
    const { cards } = await open(programme('a', 'b', 'c', 'd'), [
      sale('a', { mayCostMore: true }),
      sale('b', { state: 'sold_out', fromPriceCents: null }),
      sale('c', { state: 'closed', fromPriceCents: null }),
      sale('d', { fromPriceCents: 0 }),
    ]);
    const said = cards.map((card) => card.querySelector('[data-price]')?.textContent.trim());
    expect(said[0]).toMatch(/à partir de\s+20,00\s€/u);
    expect(said.slice(1)).toEqual(['Complet', 'Pas en vente', 'Gratuit']);
    const gestures = cards.map((card) => card.querySelector('a')?.textContent.trim());
    expect(gestures).toEqual([
      'Prendre ma place',
      'Voir la soirée',
      'Voir la soirée',
      'Prendre ma place',
    ]);
  });

  it('sans les prix, chaque billet mène quand même à sa soirée', async () => {
    const { fixture, http, cards } = await open(programme('a', 'b'));
    http.expectOne(SALES_URL).flush(null, { status: 500, statusText: 'Panne' });
    await fixture.whenStable();
    expect(cards.map((card) => card.querySelector('a')?.getAttribute('href'))).toEqual([
      '/evenements/a',
      '/evenements/b',
    ]);
  });

  it('déplie les suivantes sur demande', async () => {
    const slugs = Array.from({ length: 13 }, (_, n) => `s${n}`);
    const { fixture, host } = await open(programme(...slugs), []);
    expect(host.querySelectorAll('li')).toHaveLength(9);
    const more = host.querySelector<HTMLButtonElement>('[data-more]');
    expect(more?.textContent).toContain('les 3 suivantes');
    more?.click();
    await fixture.whenStable();
    expect(host.querySelectorAll('li')).toHaveLength(12);
    expect(host.querySelector('[data-more]')).toBeNull();
  });

  it('distingue un programme vide d’une panne, sans rien demander', async () => {
    const empty = await open(programme());
    expect(empty.host.querySelector('[data-empty]')).not.toBeNull();
    empty.http.expectNone(SALES_URL);
    TestBed.resetTestingModule();
    const broken = await open({ kind: 'unreadable' });
    expect(broken.host.textContent).toContain('ne s’affiche pas pour l’instant');
    broken.http.expectNone(SALES_URL);
  });
});
