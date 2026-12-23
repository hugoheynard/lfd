import { FRESH_MS, keptReading, RESCUE_SECONDS } from './kept-reading';
import { MemoryStore } from './memory-store';

const START = 5_000_000_000;
const RESCUE_MS = RESCUE_SECONDS * 1000;

describe('la lecture gardée', () => {
  let store: MemoryStore;
  beforeEach(() => {
    store = new MemoryStore();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  const at = (now: number, read: () => Promise<string>) =>
    keptReading(store, 'liste', now, read).then((kept) => kept?.value ?? null);
  const down = () => Promise.reject<string>(new Error('panne'));

  it('ne relit pas avant soixante secondes', async () => {
    expect(await at(START, async () => 'un')).toBe('un');
    expect(await at(START + FRESH_MS - 1, async () => 'deux')).toBe('un');
    expect(await at(START + FRESH_MS, async () => 'deux')).toBe('deux');
  });

  it("sert l'ancienne une heure si l'API tombe, puis plus rien", async () => {
    await at(START, async () => 'un');
    expect(await at(START + FRESH_MS, down)).toBe('un');
    expect(await at(START + RESCUE_MS - 1, down)).toBe('un');
    expect(await at(START + RESCUE_MS + FRESH_MS, down)).toBeNull();
  });

  it("rend null, sans inventer, quand rien n'a jamais été lu", async () => {
    expect(await at(START, down)).toBeNull();
  });

  it("à l'expiration, un seul relit : les autres gardent l'ancienne", async () => {
    await at(START, async () => 'un');
    let answer: (value: string) => void = () => undefined;
    const slow = at(START + FRESH_MS, () => new Promise<string>((resolve) => (answer = resolve)));
    await vi.waitFor(() => expect(store.writes).toBe(2));
    const second = vi.fn(async () => 'trois');
    expect(await at(START + FRESH_MS + 1, second)).toBe('un');
    expect(second).not.toHaveBeenCalled();
    answer('deux');
    expect(await slow).toBe('deux');
  });
});
