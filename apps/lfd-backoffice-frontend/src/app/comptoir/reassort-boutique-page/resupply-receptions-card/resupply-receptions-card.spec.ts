import { TestBed } from '@angular/core/testing';
import type { ResupplyReceptionView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { ResupplyReceiptsService } from '../resupply-receipts.service';
import { ResupplyReceptionsCard } from './resupply-receptions-card';

/** « Réceptionner » d'un geste, puis l'écart par ligne (lot R2, 2026-10-21). */
const LINE = {
  sku: 'CRO',
  label: 'Croissant',
  expectedQuantity: 24,
  receivedQuantity: null,
  saleUnit: 'piece' as const,
};
const EXPECTED: ResupplyReceptionView = {
  resupplyId: 'r1',
  target: 'tomorrow',
  origin: 'counter',
  name: null,
  placedAt: '2026-01-01T18:00:00.000Z',
  placedBy: 'Max',
  status: 'expected',
  arrivedAt: null,
  arrivedBy: null,
  launchedAt: null,
  launchedBy: null,
  departedAt: null,
  departedBy: null,
  receivedAt: null,
  receivedBy: null,
  lines: [LINE],
};

class FakeService {
  readonly calls: string[] = [];
  fail = false;
  correctReceived(_s: string, resupplyId: string, sku: string, quantity: number): Promise<void> {
    this.calls.push(`correct ${resupplyId} ${sku} ${String(quantity)}`);
    return Promise.resolve();
  }
  receiveResupply(siteId: string, resupplyId: string): Promise<void> {
    this.calls.push(`receive ${siteId} ${resupplyId}`);
    return this.fail ? Promise.reject(new Error('refusé')) : Promise.resolve();
  }
}

function mount(receptions: readonly ResupplyReceptionView[], canWrite: boolean) {
  const service = new FakeService();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ResupplyReceptionsCard],
    providers: [{ provide: ResupplyReceiptsService, useValue: service }],
  });
  const fixture = TestBed.createComponent(ResupplyReceptionsCard);
  fixture.componentRef.setInput('siteId', 'site_v');
  fixture.componentRef.setInput('receptions', receptions);
  fixture.componentRef.setInput('canWrite', canWrite);
  let changed = 0;
  fixture.componentInstance.changed.subscribe(() => (changed += 1));
  fixture.detectChanges();
  return { fixture, service, root: fixture.nativeElement as HTMLElement, changed: () => changed };
}

describe('ResupplyReceptionsCard', () => {
  /** Lot R3e : attendu ou arrivé, et Réceptionner ne l'attend pas. */
  it('dit « Attendu » tant que rien n’est signalé, « Arrivé » ensuite, et laisse réceptionner', () => {
    const arrived: ResupplyReceptionView = {
      ...EXPECTED,
      resupplyId: 'r2',
      arrivedAt: '2026-01-02T06:30:00.000Z',
      arrivedBy: 'Paul',
    };
    const { root } = mount([EXPECTED, arrived], true);

    const first = root.querySelector('[data-resupply-reception="r1"]');
    const second = root.querySelector('[data-resupply-reception="r2"]');
    expect(first?.querySelector('[data-resupply-awaited]')?.textContent).toContain('Attendu');
    expect(first?.querySelector('[data-resupply-arrived]')).toBeNull();
    expect(second?.querySelector('[data-resupply-arrived]')?.textContent).toContain('Arrivé');
    expect(second?.querySelector('[data-resupply-arrived-by]')?.textContent).toContain(
      'Arrivé, signalé par Paul à 07:30',
    );
    expect(root.querySelectorAll('[data-resupply-receive]')).toHaveLength(2);
  });

  /** R4d : le chemin Envoyé → Lancé → Parti → Arrivé, et Réceptionner toujours permis. */
  it('montre les étapes atteintes dans l’ordre, avec l’heure et l’auteur, et laisse réceptionner', () => {
    const departed: ResupplyReceptionView = {
      ...EXPECTED,
      target: 'asap',
      launchedAt: '2026-01-02T06:05:00.000Z',
      launchedBy: 'Max',
      departedAt: '2026-01-02T07:30:00.000Z',
      departedBy: 'Léa',
    };
    const { root } = mount([departed], true);

    const steps = [...root.querySelectorAll('[data-resupply-step]')];
    expect(steps.map((step) => step.getAttribute('data-resupply-step'))).toEqual([
      'sent',
      'launched',
      'departed',
    ]);
    expect(steps[1]?.textContent).toContain('Lancé');
    expect(steps[1]?.textContent).toContain('07:05 · Max');
    expect(steps[2]?.textContent).toContain('Parti');
    expect(steps[2]?.textContent).toContain('08:30 · Léa');
    expect(root.querySelectorAll('[data-resupply-receive]')).toHaveLength(1);
  });

  it('montre l’attendu en lecture et un seul bouton « Réceptionner », qui prévient la page', async () => {
    const { root, service, changed, fixture } = mount([EXPECTED], true);

    expect(root.querySelector('[data-resupply-reception-line="CRO"]')?.textContent).toContain('24');
    expect(root.querySelectorAll('[data-resupply-receive]')).toHaveLength(1);
    expect(root.querySelector('fold-number-input')).toBeNull();

    root.querySelector<HTMLButtonElement>('[data-resupply-receive]')?.click();
    await fixture.whenStable();

    expect(service.calls).toEqual(['receive site_v r1']);
    expect(changed()).toBe(1);
  });

  it('un réassort nommé se lit sous son nom, la visée à côté (R1g)', () => {
    const { root } = mount(
      [EXPECTED, { ...EXPECTED, resupplyId: 'r2', name: 'Vitrine du matin' }],
      true,
    );

    expect(
      root.querySelector('[data-resupply-reception="r1"] [data-resupply-reception-name]'),
    ).toBeNull();
    const named = root.querySelector('[data-resupply-reception="r2"] .reception-head');
    expect(named?.querySelector('[data-resupply-reception-name]')?.textContent).toBe(
      'Vitrine du matin',
    );
    expect(named?.textContent).toContain('Pour demain');
  });

  it('marque « Envoyé par le fournil » le réassort du fournil, qui se réceptionne en un geste (R1d)', async () => {
    const fromBakehouse: ResupplyReceptionView = { ...EXPECTED, origin: 'bakehouse' };
    const { root, service, fixture } = mount(
      [EXPECTED, { ...fromBakehouse, resupplyId: 'r2' }],
      true,
    );

    expect(
      root.querySelector('[data-resupply-reception="r1"] [data-resupply-reception-bakehouse]'),
    ).toBeNull();
    const marked = root.querySelector('[data-resupply-reception="r2"]');
    expect(marked?.querySelector('[data-resupply-reception-bakehouse]')?.textContent).toContain(
      'Envoyé par le fournil',
    );

    marked?.querySelector<HTMLButtonElement>('[data-resupply-receive]')?.click();
    await fixture.whenStable();

    expect(service.calls).toEqual(['receive site_v r2']);
  });

  /** Plan A1, lot A1.4 : le pain rendu, sorti de la réserve, se réceptionne comme les autres. */
  it('marque « Pain rendu, envoyé par la réserve » une sortie de réserve, qui se réceptionne', async () => {
    const fromReserve: ResupplyReceptionView = { ...EXPECTED, origin: 'reserve', resupplyId: 'r3' };
    const { root, service, fixture } = mount([fromReserve], true);

    const marked = root.querySelector('[data-resupply-reception="r3"]');
    expect(marked?.querySelector('[data-resupply-reception-reserve]')?.textContent).toContain(
      'Pain rendu, envoyé par la réserve',
    );
    expect(marked?.querySelector('[data-resupply-reception-bakehouse]')).toBeNull();

    marked?.querySelector<HTMLButtonElement>('[data-resupply-receive]')?.click();
    await fixture.whenStable();

    expect(service.calls).toEqual(['receive site_v r3']);
  });

  it('dit le refus du serveur sans prévenir la page', async () => {
    const { root, service, changed, fixture } = mount([EXPECTED], true);
    service.fail = true;

    root.querySelector<HTMLButtonElement>('[data-resupply-receive]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(changed()).toBe(0);
    expect(root.querySelector('fold-callout')).not.toBeNull();
  });

  it('réceptionné : qui et quand, le reçu corrigeable ; en lecture seule, rien à faire', () => {
    const received: ResupplyReceptionView = {
      ...EXPECTED,
      status: 'received',
      receivedAt: '2026-01-02T07:05:00.000Z',
      receivedBy: 'Lou',
      lines: [{ ...LINE, receivedQuantity: 24 }],
    };
    const writer = mount([received], true);
    expect(writer.root.querySelector('[data-resupply-received-by]')?.textContent).toContain(
      'Réceptionné par Lou à 08:05',
    );
    expect(writer.root.querySelector('fold-number-input')).not.toBeNull();
    expect(writer.root.querySelector('[data-resupply-receive]')).toBeNull();

    const reader = mount([EXPECTED], false);
    expect(reader.root.querySelector('[data-resupply-receive]')).toBeNull();
  });

  it('sans réassort envoyé, le dit', () => {
    const { root } = mount([], true);
    expect(root.querySelector('[data-resupply-receptions-empty]')).not.toBeNull();
  });

  /** Lot L2b-4 : au poids, l'attendu et le reçu se disent en kilos, se corrigent en grammes. */
  it('dit l’attendu « 1,25 kg », relit la correction en kilos et envoie des grammes', async () => {
    const weighed: ResupplyReceptionView = {
      ...EXPECTED,
      status: 'received',
      receivedAt: '2026-01-02T07:00:00.000Z',
      receivedBy: 'Lou',
      lines: [
        LINE,
        {
          sku: 'GRA',
          label: 'Saumon gravlax',
          expectedQuantity: 1250,
          receivedQuantity: 1250,
          saleUnit: 'weight',
        },
      ],
    };
    const { fixture, service, root } = mount([weighed], true);
    const line = (sku: string) => root.querySelector(`[data-resupply-reception-line="${sku}"]`);

    expect(line('GRA')?.textContent).toContain('1,25 kg');
    expect(line('GRA')?.textContent).toContain('Reçu, en grammes');
    expect(line('CRO')?.textContent).toContain('24');
    expect(line('CRO')?.textContent).not.toContain('kg');

    const card = fixture.componentInstance;
    card['setDraft'](weighed, weighed.lines[1]!, 1190);
    fixture.detectChanges();
    expect(line('GRA')?.textContent).toContain('1,19 kg');
    await card['correct'](weighed, weighed.lines[1]!);

    expect(service.calls).toEqual(['correct r1 GRA 1190']);
  });

  it('en lecture seule, le reçu au poids se lit en kilos', () => {
    const weighed: ResupplyReceptionView = {
      ...EXPECTED,
      status: 'received',
      receivedAt: '2026-01-02T07:00:00.000Z',
      receivedBy: 'Lou',
      lines: [
        {
          sku: 'GRA',
          label: 'Saumon gravlax',
          expectedQuantity: 2000,
          receivedQuantity: 1940,
          saleUnit: 'weight',
        },
      ],
    };
    const { root } = mount([weighed], false);

    expect(root.querySelector('[data-resupply-received]')?.textContent).toContain('1,94 kg');
  });
});
