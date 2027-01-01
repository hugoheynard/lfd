import type { FolieEventPublicEventView } from '@lfd/folie-event-contracts';

import type { RenderContext } from './app/event.views';
import { FRESH_MS } from './kept-reading';
import { MemoryStore } from './memory-store';
import { type PageDependencies, servePage } from './page-server';

const START = 5_000_000_000;

const event = (slug: string): FolieEventPublicEventView => ({
  slug,
  status: 'published',
  title: { fr: slug },
  text: null,
  posterUrl: null,
  posterColor: null,
  minimumAge: null,
  entryConditions: null,
  partners: [],
  venue: null,
  sessions: [],
  ticketTypes: [],
});

/** Une API et un site en mémoire, dont chaque appel se compte. */
function world() {
  const store = new MemoryStore();
  const pages = new Map([['soiree', event('soiree')]]);
  const state = { now: START, version: 'v1', down: false, renderFails: false };
  const asked: string[] = [];
  const rendered: string[] = [];
  const pending: Promise<void>[] = [];
  const answer = <T>(name: string, value: T): Promise<T> => {
    asked.push(name);
    return state.down ? Promise.reject(new Error('panne')) : Promise.resolve(value);
  };
  const dependencies = (): PageDependencies => ({
    store,
    version: state.version,
    now: state.now,
    api: {
      find: (slug) => answer(slug, pages.get(slug) ?? null),
      upcoming: () => answer('upcoming', []),
      addresses: () => answer('addresses', [...pages.keys()]),
    },
    render: (path: string, reading: RenderContext['reading']) => {
      rendered.push(path);
      return Promise.resolve(
        state.renderFails
          ? new Response('cassé', { status: 503 })
          : new Response(`${path} ${reading?.kind ?? 'aucune'}`),
      );
    },
    later: (work) => void pending.push(work),
  });
  const visit = async (path: string, init?: RequestInit) => {
    const response = await servePage(new Request(`https://hote.test${path}`, init), dependencies());
    await Promise.all(pending);
    return response;
  };
  return { state, pages, asked, rendered, visit };
}

describe('servir une page', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('rend une fois pour tous, quels que soient les paramètres', async () => {
    const w = world();
    expect((await w.visit('/evenements/soiree')).status).toBe(200);
    const second = await w.visit('/evenements/soiree/?utm_source=x');
    expect(await second.text()).toBe('/evenements/soiree found');
    expect(second.headers.get('cache-control')).toBe('no-cache');
    expect(w.rendered).toHaveLength(1);
    expect(w.asked).toEqual(['addresses', 'soiree']);
  });

  it("l'accueil se garde, puis se rend de nouveau quand sa liste est relue", async () => {
    const w = world();
    expect(await (await w.visit('/')).text()).toBe('/ programme');
    expect((await w.visit('/?utm_source=x')).status).toBe(200);
    expect(w.rendered).toEqual(['/']);
    w.state.now += FRESH_MS;
    await w.visit('/');
    expect(w.asked).toEqual(['upcoming', 'upcoming']);
    expect(w.rendered).toEqual(['/', '/']);
  });

  it("l'accueil sert la liste d'avant si l'API tombe, et dit 503 s'il n'a rien", async () => {
    const w = world();
    await w.visit('/');
    w.state.now += FRESH_MS;
    w.state.down = true;
    expect((await w.visit('/')).status).toBe(200);
    const bare = world();
    bare.state.down = true;
    const response = await bare.visit('/');
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('/ unreadable');
  });

  it("mille adresses inventées ne coûtent ni lecture ni rendu de plus qu'une", async () => {
    const w = world();
    for (const path of ['a', 'b', 'Soiree', 'soiree;a=1', '%73oiree', 'x'.repeat(90)]) {
      const response = await w.visit(`/evenements/${path}`);
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(w.asked).toEqual(['addresses']);
    expect(w.rendered).toEqual(['/evenements/introuvable']);
  });

  it("une adresse hors des événements répond 404 sans rien demander à l'API", async () => {
    const w = world();
    expect((await w.visit('/nulle-part')).status).toBe(404);
    expect((await w.visit('/evenements/soiree/payer')).status).toBe(404);
    expect(w.asked).toEqual([]);
    expect(w.rendered).toHaveLength(1);
  });

  it("sert la page d'avant si l'API tombe, même après une mise en ligne", async () => {
    const w = world();
    await w.visit('/evenements/soiree');
    w.state.now += FRESH_MS;
    w.state.down = true;
    w.state.version = 'v2';
    expect((await w.visit('/evenements/soiree')).status).toBe(200);
    expect(w.rendered).toHaveLength(2);
  });

  it("une soirée retirée ne revient pas, même si l'API tombe ensuite", async () => {
    const w = world();
    await w.visit('/evenements/soiree');
    w.pages.delete('soiree');
    w.state.now += FRESH_MS;
    expect((await w.visit('/evenements/soiree')).status).toBe(404);
    w.state.now += FRESH_MS;
    w.state.down = true;
    expect((await w.visit('/evenements/soiree')).status).toBe(404);
  });

  it("sans liste lisible, dit 503 et ne demande pas la page à l'API en panne", async () => {
    const w = world();
    w.state.down = true;
    const response = await w.visit('/evenements/soiree');
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(w.asked).toEqual(['addresses']);
  });

  it('une ancienne adresse mène à la courante, sans que le navigateur le retienne', async () => {
    const w = world();
    w.pages.set('avant', event('soiree'));
    const moved = await w.visit('/evenements/avant');
    expect([moved.status, moved.headers.get('location')]).toEqual([302, '/evenements/soiree']);
    expect(moved.headers.get('cache-control')).toBe('no-store');
    expect(w.rendered).toEqual([]);
  });

  it('une adresse changée à l’instant répond dès la redirection', async () => {
    const w = world();
    await w.visit('/evenements/inconnue');
    // Renommée après la lecture de la liste : `soiree` mène à une adresse qu'elle ignore.
    w.pages.set('soiree', event('neuve'));
    w.pages.set('neuve', event('neuve'));
    expect((await w.visit('/evenements/soiree')).headers.get('location')).toBe('/evenements/neuve');
    expect((await w.visit('/evenements/neuve')).status).toBe(200);
  });

  it('un rendu cassé ne se garde pas', async () => {
    const w = world();
    w.state.renderFails = true;
    expect((await w.visit('/evenements/soiree')).status).toBe(503);
    expect((await w.visit('/nulle-part')).status).toBe(503);
    w.state.renderFails = false;
    expect((await w.visit('/evenements/soiree')).status).toBe(200);
    expect((await w.visit('/nulle-part')).status).toBe(404);
  });

  it('« mes billets » : une page pour tous, que rien ne garde ni ne référence', async () => {
    const w = world();
    await w.visit('/billets');
    const second = await w.visit('/billets?x=1');
    expect(second.status).toBe(200);
    expect(second.headers.get('cache-control')).toBe('no-store');
    expect(second.headers.get('x-robots-tag')).toBe('noindex');
    expect(w.rendered).toEqual(['/billets']);
    expect(w.asked).toEqual([]);
  });

  it('un texte légal se sert à son adresse ; ses versions partagent une seule page rendue', async () => {
    const w = world();
    expect((await w.visit('/cgu')).status).toBe(200);
    expect((await w.visit('/textes/01M25P05R04VWHBD88RGQW248E')).status).toBe(200);
    expect((await w.visit('/textes/01MAHHT9Q1MWGGX8G229CRHH9H')).status).toBe(200);
    expect(w.rendered).toEqual(['/cgu', '/textes/version']);
    expect((await w.visit('/textes/nimporte-quoi')).status).toBe(404);
    expect(w.asked).toEqual([]);
  });

  it.each(['/convive', '/invitation', '/billets/invitation'])(
    '%s : la même page vide pour tous',
    async (path) => {
      const w = world();
      const first = await w.visit(path);
      const second = await w.visit(`${path}?jeton=x`, {
        headers: { 'x-folie-event-guest-token': 'jeton', cookie: 'a=b' },
      });
      expect(await second.text()).toBe(await first.text());
      expect(second.headers.get('cache-control')).toBe('no-store');
      expect(second.headers.get('x-robots-tag')).toBe('noindex');
      expect(w.rendered).toEqual([path]);
      expect(w.asked).toEqual([]);
    },
  );

  it('refuse une écriture', async () => {
    expect((await world().visit('/evenements/soiree', { method: 'POST' })).status).toBe(405);
  });
});
