import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { RetailSalesEntityView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { parisToday } from '../../../../shared/paris-today';
import { RetailSalesService } from '../../../retail-sales.service';
import { RetailSalesStart } from './retail-sales-start';

const DAY_MS = 86_400_000;
const NOW = Date.now();
const TODAY = parisToday(new Date(NOW));
const YESTERDAY = parisToday(new Date(NOW - DAY_MS));
const LATER = parisToday(new Date(NOW + 5 * DAY_MS));
const slash = (day: string): string => day.split('-').reverse().join('/');

const entity = (patch: Partial<RetailSalesEntityView> = {}): RetailSalesEntityView => ({
  legalEntityId: 'le1',
  name: 'La Folie Douce',
  startsOn: null,
  startLocked: false,
  hasLedgerExport: true,
  ...patch,
});

interface World {
  readonly fixture: ComponentFixture<RetailSalesStart>;
  readonly sent: { readonly startsOn: string | null; readonly key: string }[];
  readonly said: string[];
  readonly changes: () => number;
}

async function mount(
  view: RetailSalesEntityView,
  { canWrite = true, refusal }: { canWrite?: boolean; refusal?: HttpErrorResponse } = {},
): Promise<World> {
  const sent: { startsOn: string | null; key: string }[] = [];
  const said: string[] = [];
  let changes = 0;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RetailSalesService,
        useValue: {
          setStart: (_id: string, startsOn: string | null, key: string) => {
            sent.push({ startsOn, key });
            return refusal === undefined ? Promise.resolve() : Promise.reject(refusal);
          },
        } satisfies Pick<RetailSalesService, 'setStart'>,
      },
      { provide: NotifyService, useValue: { success: (message: string) => said.push(message) } },
    ],
  });
  const fixture = TestBed.createComponent(RetailSalesStart);
  fixture.componentRef.setInput('entity', view);
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentInstance.changed.subscribe(() => (changes += 1));
  await fixture.whenStable();
  return { fixture, sent, said, changes: () => changes };
}

const host = (world: World): HTMLElement => world.fixture.nativeElement as HTMLElement;
const text = (world: World): string => (host(world).textContent ?? '').replace(/\s+/gu, ' ');

function button(world: World, label: string): HTMLButtonElement {
  const found = [...host(world).querySelectorAll('button')].find((each) =>
    (each.textContent ?? '').includes(label),
  );
  if (found === undefined) throw new Error(`pas de bouton « ${label} »`);
  return found;
}

async function click(world: World, label: string): Promise<void> {
  button(world, label).click();
  await world.fixture.whenStable();
}

async function type(world: World, day: string): Promise<void> {
  const field = host(world).querySelector('input');
  if (field === null) throw new Error('pas de champ de date');
  field.value = day;
  field.dispatchEvent(new Event('input'));
  field.dispatchEvent(new Event('change'));
  await world.fixture.whenStable();
}

describe('RetailSalesStart', () => {
  it('sans premier fichier d’export : le dit, sans champ de date', async () => {
    const world = await mount(entity({ hasLedgerExport: false }));

    expect(text(world)).toContain('Générer d’abord le premier fichier');
    expect(host(world).querySelector('input, button')).toBeNull();
  });

  it('sans date : rien n’est enregistré, un jour passé ne se choisit pas', async () => {
    const world = await mount(entity());

    expect(text(world)).toContain('Aucune vente n’est enregistrée');
    expect(host(world).querySelector('input')?.min).toBe(TODAY);
    expect(button(world, 'Commencer à cette date').disabled).toBe(true);
    await type(world, YESTERDAY);
    expect(button(world, 'Commencer à cette date').disabled).toBe(true);
    await type(world, TODAY);
    expect(button(world, 'Commencer à cette date').disabled).toBe(false);
  });

  it('poser la date se confirme, avec ce qu’elle engage', async () => {
    const world = await mount(entity());
    await type(world, TODAY);
    await click(world, 'Commencer à cette date');

    expect(world.sent).toEqual([]);
    expect(text(world)).toContain(`passées à partir du ${slash(TODAY)}`);
    expect(text(world)).toContain('relevé Stripe');
    expect(text(world)).toContain('ne pourra plus changer');

    await click(world, 'Commencer à cette date');
    expect(world.sent.map(({ startsOn }) => startsOn)).toEqual([TODAY]);
    expect(world.said).toEqual([`La Folie Douce — Date de départ : ${slash(TODAY)}.`]);
    expect(world.changes()).toBe(1);
  });

  it('« Annuler » n’envoie rien', async () => {
    const world = await mount(entity());
    await type(world, TODAY);
    await click(world, 'Commencer à cette date');
    host(world)
      .querySelector('[role="group"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await world.fixture.whenStable();

    expect(world.sent).toEqual([]);
    expect(button(world, 'Commencer à cette date').disabled).toBe(false);
  });

  it('date posée sans vente : elle se change ou se retire, après confirmation', async () => {
    const world = await mount(entity({ startsOn: TODAY }));
    expect(text(world)).toContain(`Enregistrées depuis le ${slash(TODAY)}`);

    await type(world, LATER);
    await click(world, 'Changer la date');
    await click(world, 'Changer la date');
    await click(world, 'Retirer la date');
    expect(text(world)).toContain('ne pourra pas être remise');
    await click(world, 'Retirer la date');

    expect(world.sent.map(({ startsOn }) => startsOn)).toEqual([LATER, null]);
  });

  it('une date à venir ne dit pas que des ventes sont déjà enregistrées', async () => {
    const world = await mount(entity({ startsOn: LATER }));
    expect(text(world)).toContain(`Elles s’enregistreront à partir du ${slash(LATER)}`);
  });

  it('date figée : la date et sa raison, aucun geste', async () => {
    const world = await mount(entity({ startsOn: YESTERDAY, startLocked: true }));

    expect(text(world)).toContain(`Enregistrées depuis le ${slash(YESTERDAY)}`);
    expect(text(world)).toContain('Cette date ne change plus');
    expect(host(world).querySelector('input, button')).toBeNull();
  });

  it('sans droit d’écriture : aucun geste, et le droit qu’il faut', async () => {
    const world = await mount(entity(), { canWrite: false });

    expect(host(world).querySelector('input, button')).toBeNull();
    expect(text(world)).toContain("droit d'écriture sur Finance de la société");
  });

  it('affiche le refus de l’API tel quel, et réessaie sous la même clé', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { message: 'Le jour est passé.' },
    });
    const world = await mount(entity(), { refusal });
    await type(world, TODAY);
    for (let attempt = 0; attempt < 2; attempt++) {
      await click(world, 'Commencer à cette date');
      await click(world, 'Commencer à cette date');
    }

    expect(host(world).querySelector('[data-retail-start-error]')?.textContent).toContain(
      'Le jour est passé.',
    );
    expect(world.sent).toHaveLength(2);
    expect(world.sent[0]?.key).toBe(world.sent[1]?.key);
    expect(world.changes()).toBe(0);
  });
});
