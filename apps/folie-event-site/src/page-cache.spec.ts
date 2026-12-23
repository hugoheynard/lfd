import { cacheKey, canonicalPath, FRESH_MS, isKept, keep, readKept, served } from './page-cache';

/** Un cache en mémoire, qui ne fait que ce que le Worker lui demande. */
class MemoryCache implements Pick<Cache, 'match' | 'put'> {
  private readonly pages = new Map<string, Response>();

  match(key: RequestInfo | URL): Promise<Response | undefined> {
    return Promise.resolve(this.pages.get(String(key))?.clone());
  }

  put(key: RequestInfo | URL, page: Response): Promise<void> {
    this.pages.set(String(key), page);
    return Promise.resolve();
  }
}

const RENDERED = 1_000_000;

describe('la page gardée', () => {
  it('retire la barre finale, et garde la racine', () => {
    expect(canonicalPath('/evenements/soiree/')).toBe('/evenements/soiree');
    expect(canonicalPath('/')).toBe('/');
    expect(canonicalPath('//')).toBe('/');
  });

  it("ne garde que les pages d'événement", () => {
    expect(isKept('/evenements/soiree-d-essai')).toBe(true);
    expect(isKept('/evenements/Soiree')).toBe(false);
    expect(isKept('/evenements/soiree/payer')).toBe(false);
    expect(isKept('/billets')).toBe(false);
  });

  it('change de clé à chaque version du site', () => {
    expect(cacheKey('v1', '/evenements/a')).not.toBe(cacheKey('v2', '/evenements/a'));
  });

  it('reste fraîche soixante secondes, puis ne sert plus que de secours', async () => {
    const cache = new MemoryCache();
    await keep(cache, 'cle', new Response('page'), RENDERED);

    expect((await readKept(cache, 'cle', RENDERED + FRESH_MS - 1))?.fresh).toBe(true);
    const old = await readKept(cache, 'cle', RENDERED + FRESH_MS);
    expect(old?.fresh).toBe(false);
    expect(await old?.response.text()).toBe('page');
    expect(await readKept(cache, 'autre', RENDERED)).toBeNull();
  });

  it("ne montre pas l'heure du rendu, et ne laisse pas garder une erreur", async () => {
    const cache = new MemoryCache();
    await keep(cache, 'cle', new Response('page'), RENDERED);
    const kept = await readKept(cache, 'cle', RENDERED);
    const answer = served(kept?.response ?? new Response(), 'cache');

    expect(answer.headers.has('x-rendered-at')).toBe(false);
    expect(answer.headers.get('cache-control')).toBe('no-cache');
    expect(served(new Response('', { status: 503 }), 'render').headers.get('cache-control')).toBe(
      'no-store',
    );
  });
});
