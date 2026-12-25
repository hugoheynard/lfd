import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { GiftOfferView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { commerceOperation } from '../../operations/commerce-operation.testing';
import { CommerceOperationsService } from '../../operations/commerce-operations.service';
import { giftOffer } from '../gift-offer.testing';
import { GiftOffersService } from '../gift-offers.service';
import { GiftOffersPage } from './gift-offers-page';

const READER: readonly StaffPermission[] = ['lfc_order_gifts:read', 'lfc_operations:read'];
const WRITER: readonly StaffPermission[] = [...READER, 'lfc_order_gifts:write'];

interface Setup {
  readonly list?: () => Promise<readonly GiftOfferView[]>;
  readonly granted?: readonly StaffPermission[];
  readonly pause?: () => Promise<void>;
  readonly result?: string;
}

async function render({
  list = async () => [giftOffer()],
  granted = WRITER,
  pause = async () => undefined,
  result,
}: Setup = {}) {
  const said: string[] = [];
  let reads = 0;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: GiftOffersService,
        useValue: {
          list: () => {
            reads += 1;
            return list();
          },
          pause,
          resume: async () => undefined,
        },
      },
      {
        provide: CommerceOperationsService,
        useValue: { list: async () => [commerceOperation()] },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => said.push(message), error: () => undefined },
      },
      {
        provide: FoldPanelHostService,
        useValue: { open: () => ({ closed: Promise.resolve(result) }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(GiftOffersPage);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const click = async (label: string) => {
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === label)
      ?.click();
    await fixture.whenStable();
  };
  return { root, said, click, reads: () => reads };
}

describe('GiftOffersPage', () => {
  it('nomme l’opération et range les archivées à part', async () => {
    const { root } = await render({
      list: async () => [
        giftOffer(),
        giftOffer({ id: 'old', state: 'archived', archivedAt: '2026-12-20T10:00:00.000Z' }),
      ],
    });
    expect(root.textContent).toContain('Noël 2026');
    expect(root.querySelectorAll('app-gift-offer-card')).toHaveLength(2);
    expect(root.querySelectorAll('.archived app-gift-offer-card')).toHaveLength(1);
  });

  it('une panne n’est pas une liste vide', async () => {
    const { root } = await render({
      list: async () => {
        throw new Error('réseau');
      },
    });
    expect(root.textContent).toContain('Impossible de charger les offres cadeau');
    expect(root.textContent).not.toContain('Aucune offre cadeau');
  });

  it('le vide invite à créer, seulement qui peut écrire', async () => {
    expect((await render({ list: async () => [] })).root.textContent).toContain('Créez-en une');
    TestBed.resetTestingModule();
    const reader = await render({ list: async () => [], granted: READER });
    expect(reader.root.textContent).toContain('Aucune offre cadeau');
    expect(reader.root.querySelectorAll('button')).toHaveLength(0);
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render({ granted: READER });
    expect(root.textContent).toContain('137 commandes sur 500');
    expect(root.querySelectorAll('button')).toHaveLength(0);
  });

  it('sans le droit des opérations, la clé s’affiche et l’écran le dit', async () => {
    const { root } = await render({ granted: ['lfc_order_gifts:read'] });
    expect(root.textContent).toContain('noel-2026');
    expect(root.textContent).toContain("Le nom des opérations n'a pas pu être lu");
  });

  it('met en pause, annonce et relit', async () => {
    const { click, said, reads } = await render();
    await click('Mettre en pause');
    expect(said).toEqual(['Offre mise en pause.']);
    expect(reads()).toBe(2);
  });

  it('un refus reste sur l’offre, tel quel', async () => {
    const { root, click, said } = await render({
      pause: async () => {
        throw new HttpErrorResponse({
          status: 409,
          error: { code: 'x', message: 'Cette offre est déjà suspendue.' },
        });
      },
    });
    await click('Mettre en pause');
    expect(root.querySelector('app-gift-offer-card')?.textContent).toContain(
      'Cette offre est déjà suspendue.',
    );
    expect(said).toEqual([]);
  });

  it('relit après une création, pas après un renoncement', async () => {
    const created = await render({ result: 'created' });
    await created.click('Nouvelle offre');
    expect(created.said).toEqual(['Offre créée.']);
    expect(created.reads()).toBe(2);
    TestBed.resetTestingModule();
    const cancelled = await render();
    await cancelled.click('Nouvelle offre');
    expect(cancelled.reads()).toBe(1);
  });
});
