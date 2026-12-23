import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  EstablishRetailInvoicePayload,
  RetailInvoicePrefillView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../notify.service';
import { RetailInvoiceService } from '../retail-invoice.service';
import { RetailInvoiceDialog } from './retail-invoice-dialog';

const PREFILL: RetailInvoicePrefillView = {
  name: 'Jeanne Martin',
  addressLines: ['12 rue du Lac', '73000 Chambéry'],
  countryCode: 'BE',
  email: 'jeanne@martin.test',
};
const PAYLOAD: EstablishRetailInvoicePayload = {
  name: 'Jeanne Martin',
  addressLines: ['12 rue du Lac', '73000 Chambéry'],
  countryCode: 'BE',
  email: 'jeanne@martin.test',
};

interface World {
  readonly fixture: ComponentFixture<RetailInvoiceDialog>;
  readonly sent: { orderId: string; payload: EstablishRetailInvoicePayload; key: string }[];
  readonly closed: (boolean | undefined)[];
}

async function mount(
  prefill: RetailInvoicePrefillView = PREFILL,
  refusal?: HttpErrorResponse,
): Promise<World> {
  const sent: World['sent'] = [];
  const closed: (boolean | undefined)[] = [];
  const ref = new FoldPanelRef<boolean>(1, (result) => closed.push(result));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RetailInvoiceService,
        useValue: {
          establish: (orderId: string, payload: EstablishRetailInvoicePayload, key: string) => {
            sent.push({ orderId, payload, key });
            return refusal === undefined ? Promise.resolve('inv_1') : Promise.reject(refusal);
          },
        } satisfies Pick<RetailInvoiceService, 'establish'>,
      },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(RetailInvoiceDialog);
  fixture.componentRef.setInput('data', { orderId: 'ord_1', orderNumber: 'ORD-1042', prefill });
  // Le focus ne se pose que dans un élément attaché au document.
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  return { fixture, sent, closed };
}

const host = ({ fixture }: World): HTMLElement => fixture.nativeElement as HTMLElement;
const text = (world: World): string => (host(world).textContent ?? '').replace(/\s+/gu, ' ');

function field(world: World, name: string): HTMLInputElement | HTMLTextAreaElement {
  const found = host(world).querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[data-retail-invoice-${name}] :is(input, textarea)`,
  );
  if (found === null) throw new Error(`pas de champ ${name}`);
  return found;
}

async function type(world: World, name: string, value: string): Promise<void> {
  const target = field(world, name);
  target.value = value;
  target.dispatchEvent(new Event('input'));
  await world.fixture.whenStable();
}

async function click(world: World, label: string): Promise<void> {
  const button = [...host(world).querySelectorAll('button')].find((each) =>
    (each.textContent ?? '').includes(label),
  );
  if (button === undefined) throw new Error(`pas de bouton « ${label} »`);
  button.click();
  await world.fixture.whenStable();
}

describe('RetailInvoiceDialog', () => {
  it('se préremplit de ce qu’on sait, et demande un nom complet', async () => {
    const world = await mount();
    expect(field(world, 'name').value).toBe('Jeanne Martin');
    expect(field(world, 'address').value).toBe('12 rue du Lac\n73000 Chambéry');
    expect(field(world, 'country').value).toBe('Belgique');
    expect(field(world, 'email').value).toBe('jeanne@martin.test');
    expect(text(world)).toContain('Une commande passée sans compte n’a souvent qu’un prénom');
  });

  it('sans pays connu : propose la France et demande de vérifier', async () => {
    const world = await mount({ ...PREFILL, countryCode: null });
    expect(field(world, 'country').value).toBe('France');
    expect(text(world)).toContain('La commande ne dit pas le pays');
  });

  it('champs manquants : l’erreur sous chacun, le focus sur le premier, rien ne part', async () => {
    const world = await mount({ name: '', addressLines: [], countryCode: null, email: null });
    expect(text(world)).not.toContain('Le nom manque');
    await click(world, 'Établir la facture');

    expect(text(world)).toContain('Le nom manque');
    expect(text(world)).toContain('L’adresse manque');
    expect(text(world)).not.toContain('Émettre la facture');
    expect(document.activeElement).toBe(field(world, 'name'));
    expect(world.sent).toEqual([]);
  });

  it('se confirme avant d’émettre : au nom de qui, sans retour, sans e-mail', async () => {
    const world = await mount();
    await click(world, 'Établir la facture');
    expect(world.sent).toEqual([]);
    expect(text(world)).toContain(
      'La facture sera au nom de « Jeanne Martin ». Une facture émise ne se modifie pas. Aucun e-mail ne part.',
    );
    expect(field(world, 'name').disabled).toBe(true);

    await click(world, 'Émettre la facture');
    expect(world.sent.map(({ orderId, payload }) => ({ orderId, payload }))).toEqual([
      { orderId: 'ord_1', payload: PAYLOAD },
    ]);
    expect(world.closed).toEqual([true]);
  });

  it('« Revenir » n’émet rien et rend la saisie', async () => {
    const world = await mount();
    await click(world, 'Établir la facture');
    await click(world, 'Revenir');
    expect(world.sent).toEqual([]);
    expect(field(world, 'name').disabled).toBe(false);
  });

  it('un nom d’un seul mot se signale avant d’émettre', async () => {
    const world = await mount({ ...PREFILL, name: 'Jeanne' });
    await click(world, 'Établir la facture');
    expect(text(world)).toContain('Ce nom n’a qu’un mot');
  });

  it('refus : la phrase du serveur, la saisie gardée, la même clé au réessai', async () => {
    const world = await mount(
      PREFILL,
      new HttpErrorResponse({ status: 409, error: { message: 'La société n’a pas de SIRET.' } }),
    );
    await type(world, 'name', 'Jeanne Durand');
    for (let attempt = 0; attempt < 2; attempt++) {
      await click(world, 'Établir la facture');
      await click(world, 'Émettre la facture');
    }
    expect(host(world).querySelector('[data-retail-invoice-error]')?.textContent).toContain(
      'La société n’a pas de SIRET.',
    );
    expect(field(world, 'name').value).toBe('Jeanne Durand');
    expect(world.closed).toEqual([]);
    expect(world.sent).toHaveLength(2);
    expect(world.sent[1]?.key).toBe(world.sent[0]?.key);

    // Une saisie corrigée est une autre intention.
    await type(world, 'name', 'Jeanne Martin');
    await click(world, 'Établir la facture');
    await click(world, 'Émettre la facture');
    expect(world.sent[2]?.key).not.toBe(world.sent[0]?.key);
  });
});
