import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  FolieEventHoldResalePayload,
  FolieEventHoldSeatsPayload,
  FolieEventOpenSelectionPayload,
  FolieEventSelectionLineView,
  FolieEventSelectionView,
} from '@lfd/folie-event-contracts';

import { KeptSelections } from './kept-selections';
import { PurchaseApi } from './purchase-api';
import { SeatKeeping } from './seat-keeping';

const ANA = { name: 'Ana', email: 'ana@example.fr' };
const TWO: FolieEventHoldSeatsPayload = {
  sessionId: 's',
  lines: [{ ticketTypeId: 'a', count: 2 }],
};
const lost = () => new HttpErrorResponse({ status: 0 });

/** Une API en mémoire, avec ses vraies règles : garder s'ajoute, un secret rouvre la même. */
class ApiInMemory implements Partial<PurchaseApi> {
  readonly opened = new Map<string, { id: string; email: string }>();
  lines: FolieEventSelectionLineView[] = [];
  state: FolieEventSelectionView['state'] = 'open';
  capped = false;
  /** Coupures : l'appel aboutit côté serveur, sa réponse se perd. */
  loseOpen = false;
  loseHold = false;
  resalesGone = false;

  open({ secret, email }: FolieEventOpenSelectionPayload) {
    const known = this.opened.get(secret);
    if (known !== undefined && known.email !== email) {
      const error = { code: 'folie_event.selection.secret_spent', message: 'servi' };
      return Promise.reject(new HttpErrorResponse({ status: 409, error }));
    }
    const { id } = known ?? { id: `sel_${this.opened.size + 1}` };
    if (known === undefined) {
      this.lines = [];
    }
    this.opened.set(secret, { id, email });
    if (this.loseOpen) {
      this.loseOpen = false;
      return Promise.reject(lost());
    }
    return Promise.resolve({ id, secret, expiresAt: '' });
  }

  read() {
    const view: FolieEventSelectionView = {
      id: 'sel',
      state: this.state,
      payment: this.state === 'paying' ? 'engaged' : 'none',
      readAt: '',
      expiresAt: '',
      payingUntil: null,
      lines: this.lines,
      totalCents: 0,
      discountCents: 0,
      promo: null,
      billing: null,
      terms: null,
    };
    return Promise.resolve(view);
  }

  hold(_key: unknown, { sessionId, lines }: FolieEventHoldSeatsPayload) {
    if (!this.capped) {
      this.lines = [
        ...this.lines,
        ...lines.map(({ ticketTypeId, count }, index) => ({
          id: `l${this.lines.length + index}`,
          sessionId,
          ticketTypeId,
          count,
          unitPriceCents: 1500,
          paidUnitPriceCents: 1500,
          vatRatePercent: 5.5,
          resale: false,
        })),
      ];
    }
    if (this.loseHold) {
      this.loseHold = false;
      return Promise.reject(lost());
    }
    return Promise.resolve();
  }

  holdResale(_key: unknown, payload: FolieEventHoldResalePayload) {
    if (this.resalesGone) {
      const error = { code: 'folie_event.resale.gone', message: 'servi' };
      return Promise.reject(new HttpErrorResponse({ status: 409, error }));
    }
    const line = { ...payload, id: `r${this.lines.length}`, vatRatePercent: 5.5, resale: true };
    this.lines = [...this.lines, { ...line, unitPriceCents: 1500, paidUnitPriceCents: 1500 }];
    return Promise.resolve();
  }

  release(_key: unknown, lineId: string) {
    this.lines = this.lines.filter(({ id }) => id !== lineId);
    return Promise.resolve();
  }

  get held(): number {
    return this.lines.reduce((total, { count }) => total + count, 0);
  }
}

describe('garder des places', () => {
  let api: ApiInMemory;
  let keeping: SeatKeeping;

  beforeEach(() => {
    localStorage.clear();
    api = new ApiInMemory();
    TestBed.configureTestingModule({ providers: [{ provide: PurchaseApi, useValue: api }] });
    keeping = TestBed.inject(SeatKeeping);
  });

  it('range un secret de 43 caractères, sans l’adresse e-mail', async () => {
    expect(await keeping.keep('soiree', ANA, TWO)).toBe('kept');
    const kept = TestBed.inject(KeptSelections).get('soiree');
    expect(kept?.secret).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(kept?.id).toBe('sel_1');
    expect(JSON.stringify(localStorage)).not.toContain('ana@');
  });

  it('une réponse perdue en gardant : le second essai ne garde pas deux fois', async () => {
    api.loseHold = true;
    await expect(keeping.keep('soiree', ANA, TWO)).rejects.toThrow();
    expect(await keeping.keep('soiree', ANA, TWO)).toBe('kept');
    expect(api.held).toBe(2);
  });

  it('une réponse perdue en ouvrant : le second essai rouvre la même', async () => {
    api.loseOpen = true;
    await expect(keeping.keep('soiree', ANA, TWO)).rejects.toThrow();
    await keeping.keep('soiree', ANA, TWO);
    expect(api.opened.size).toBe(1);
  });

  it("d'autres places remplacent les premières", async () => {
    await keeping.keep('soiree', ANA, TWO);
    await keeping.keep('soiree', ANA, { ...TWO, lines: [{ ticketTypeId: 'b', count: 3 }] });
    expect(api.lines.map(({ ticketTypeId, count }) => [ticketTypeId, count])).toEqual([['b', 3]]);
  });

  it('un billet en revente se garde à côté des nôtres, une seule fois même renvoyé', async () => {
    const wanted = { ...TWO, resales: [{ ticketTypeId: 'a', count: 1 }] };
    expect(await keeping.keep('soiree', ANA, wanted)).toBe('kept');
    expect(await keeping.keep('soiree', ANA, wanted)).toBe('kept');
    expect(api.lines.map(({ count, resale }) => [count, resale])).toEqual([
      [2, false],
      [1, true],
    ]);
  });

  it('la revente partie entre-temps : le refus se dit, et un second essai ne double rien', async () => {
    const wanted = { ...TWO, resales: [{ ticketTypeId: 'a', count: 1 }] };
    api.resalesGone = true;
    await expect(keeping.keep('soiree', ANA, wanted)).rejects.toThrow();
    api.resalesGone = false;
    expect(await keeping.keep('soiree', ANA, wanted)).toBe('kept');
    expect(api.held).toBe(3);
  });

  it('une autre adresse prend un secret neuf', async () => {
    await keeping.keep('soiree', ANA, TWO);
    expect(await keeping.keep('soiree', { ...ANA, email: 'bob@example.fr' }, TWO)).toBe('kept');
    expect(api.opened.size).toBe(2);
  });

  it("n'annonce pas des places que l'API n'a pas gardées", async () => {
    api.capped = true;
    expect(await keeping.keep('soiree', ANA, TWO)).toBe('refused');
  });

  it('un paiement engagé ne se touche plus : on y va', async () => {
    await keeping.keep('soiree', ANA, TWO);
    api.state = 'paying';
    expect(await keeping.keep('soiree', ANA, { ...TWO, lines: [] })).toBe('kept');
    expect(api.held).toBe(2);
  });
});
