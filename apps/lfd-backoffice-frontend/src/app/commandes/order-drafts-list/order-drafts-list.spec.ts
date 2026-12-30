import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { OrderDraftSummaryView } from '@lfd/contracts';
import type { ParticularOrderDraftSummaryView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { PermissionsStore } from '../../auth/permissions.store';
import { ParticularOrderDraftsService } from '../../comptoir/particular-order-drafts.service';
import { OrderDraftsService } from '../order-drafts.service';
import { OrderDraftsList } from './order-drafts-list';

const DRAFT: OrderDraftSummaryView = {
  companyId: 'cmp_1',
  companyName: 'Café des Halles',
  content: {
    itemCount: 9,
    fulfillmentMethod: 'pickup',
    pickupAddressId: 'pick_1',
    requestedDeliveryDate: '2099-01-15',
    requestedWindow: { start: '07:00', end: '08:00' },
    estimatedPretaxCents: 4210,
  },
  savedAt: new Date().toISOString(),
  savedByName: 'Léa Martin',
};

const JEANNE: ParticularOrderDraftSummaryView = {
  person: {
    id: 'u1',
    firstName: 'Jeanne',
    lastName: 'Martin',
    maskedEmail: '',
    maskedPhone: '',
    connectable: false,
    noShowCount: 0,
  },
  content: {
    itemCount: 3,
    fulfillmentMethod: 'delivery',
    pickupAddressId: null,
    requestedDeliveryDate: null,
    requestedWindow: null,
    estimatedTotalCents: 1250,
  },
  savedAt: new Date(Date.now() + 60_000).toISOString(),
  savedByName: null,
};

async function mount(
  list: () => Promise<readonly OrderDraftSummaryView[]>,
  particulars: () => Promise<readonly ParticularOrderDraftSummaryView[]> = () =>
    Promise.resolve([]),
  counter = true,
  discard: (id: string) => Promise<void> = () => Promise.resolve(),
): Promise<{
  host: HTMLElement;
  settle: () => Promise<void>;
  navigate: ReturnType<typeof vi.spyOn>;
}> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: OrderDraftsService, useValue: { list, discard } },
      { provide: ParticularOrderDraftsService, useValue: { list: particulars, discard } },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: string) => counter || !permission.startsWith('b2b_counter') },
      },
      {
        provide: PickupAddressesService,
        useValue: { list: () => Promise.resolve([{ id: 'pick_1', label: 'Labo' }]) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(OrderDraftsList);
  // La lecture, puis le rendu de la table et de ses cellules.
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await settle();
  return { settle, host: fixture.nativeElement as HTMLElement, navigate };
}

describe('OrderDraftsList — l’onglet « Brouillons » des commandes', () => {
  it('nomme le compte, quand et par qui, et rouvre la saisie qui ramène ici', async () => {
    const { host, navigate } = await mount(() => Promise.resolve([DRAFT]));

    expect(host.textContent).toContain('Café des Halles');
    expect(host.textContent).toContain('Léa Martin');
    expect(host.textContent).toContain('L’équipe');
    expect(host.textContent).toContain('Retrait Labo');
    expect(host.textContent).toContain('07:00 – 08:00');
    expect(host.textContent).toContain('9');
    expect(host.textContent?.replace(/\s/g, '')).toContain('42,10');

    host.querySelector<HTMLElement>('[data-draft="cmp_1"]')?.click();

    expect(navigate).toHaveBeenCalledWith(['/nouvelle-commande', 'cmp_1'], {
      queryParams: { retour: '/commandes?view=drafts' },
    });
  });

  it('mêle les particuliers aux pros, les distingue, et rouvre la saisie de la personne', async () => {
    const { host, navigate } = await mount(
      () => Promise.resolve([DRAFT]),
      () => Promise.resolve([JEANNE]),
    );
    const text = host.textContent ?? '';
    // Le plus récent d'abord, toutes clientèles confondues.
    expect(text.indexOf('Jeanne Martin')).toBeLessThan(text.indexOf('Café des Halles'));
    expect(text).toContain('Particulier');
    expect(text.replace(/\s/g, '')).toContain('12,50€TTC');
    expect(text.replace(/\s/g, '')).toContain('42,10€HT');

    host.querySelector<HTMLElement>('[data-draft="u1"]')?.click();
    expect(navigate).toHaveBeenCalledWith(['/nouvelle-commande', 'particulier'], {
      queryParams: { retour: '/commandes?view=drafts', brouillon: 'u1' },
    });
  });

  it('dit ce qui manque quand une seule des deux lectures échoue', async () => {
    const { host } = await mount(
      () => Promise.resolve([DRAFT]),
      () => Promise.reject(new Error('503')),
    );
    expect(host.textContent).toContain('Café des Halles');
    expect(host.querySelector('[data-drafts-missing]')?.textContent).toContain('particuliers');
  });

  it('ne demande pas ceux des particuliers à qui ne peut pas ouvrir leur saisie', async () => {
    const particulars = vi.fn(() => Promise.resolve([JEANNE]));
    const { host } = await mount(() => Promise.resolve([DRAFT]), particulars, false);
    expect(particulars).not.toHaveBeenCalled();
    expect(host.querySelector('[data-drafts-missing]')).toBeNull();
  });

  it('sans brouillon, le dit', async () => {
    const { host } = await mount(() => Promise.resolve([]));
    expect(host.textContent).toContain('Aucun brouillon');
  });

  it('un échec de lecture ne se fait pas passer pour une liste vide', async () => {
    const { host } = await mount(() => Promise.reject(new Error('503')));
    expect(host.textContent).toContain('Impossible de charger les brouillons');
    expect(host.textContent).not.toContain('Aucun brouillon');
  });

  function buttonSaying(host: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  }

  it('jette un brouillon après confirmation, sans ouvrir la saisie', async () => {
    const discard = vi.fn(() => Promise.resolve());
    const { host, navigate, settle } = await mount(
      () => Promise.resolve([DRAFT]),
      () => Promise.resolve([JEANNE]),
      true,
      discard,
    );
    host.querySelector<HTMLElement>('[data-drop-draft="u1"]')?.click();
    await settle();
    expect(discard).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Le brouillon de Jeanne Martin sera effacé');

    buttonSaying(host, 'Jeter le brouillon')?.click();
    await settle();
    expect(discard).toHaveBeenCalledExactlyOnceWith('u1');
    expect(host.textContent).not.toContain('Jeanne Martin');
    expect(host.textContent).toContain('Café des Halles');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('garde la ligne et le dit quand le brouillon n’a pas pu être jeté', async () => {
    const { host, settle } = await mount(
      () => Promise.resolve([DRAFT]),
      undefined,
      true,
      () => Promise.reject(new Error('503')),
    );
    host.querySelector<HTMLElement>('[data-drop-draft="cmp_1"]')?.click();
    await settle();
    buttonSaying(host, 'Jeter le brouillon')?.click();
    await settle();
    expect(host.querySelector('[data-drop-error]')).not.toBeNull();
    expect(host.querySelector('[data-draft="cmp_1"]')).not.toBeNull();
  });
});
