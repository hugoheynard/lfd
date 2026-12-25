import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { GiftOfferPayload, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { CatalogueService } from '../../b2b/catalogue/catalogue.service';
import { commerceOperation } from '../../operations/commerce-operation.testing';
import { giftOffer, NOTHING_GIVEN } from '../gift-offer.testing';
import { GiftOffersService } from '../gift-offers.service';
import { GiftOfferDialog, type GiftOfferDialogData } from './gift-offer-dialog';

const NO_ELIGIBLE = 'Aucun article de l’opération « noel-2026 » ne donne droit à ce cadeau.';

interface Setup {
  readonly data: GiftOfferDialogData;
  readonly granted?: readonly StaffPermission[];
  readonly refuse?: boolean;
}

async function open({ data, granted = ['lfc_catalog:read'], refuse = false }: Setup) {
  const closed: (string | undefined)[] = [];
  const sent: { readonly gesture: string; readonly payload?: GiftOfferPayload }[] = [];
  const keys: string[] = [];
  let catalogueReads = 0;
  const answer = async () => {
    if (refuse) {
      throw new HttpErrorResponse({
        status: 400,
        error: { code: 'order_gifts.no_eligible_article', message: NO_ELIGIBLE },
      });
    }
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close: (value?: string) => closed.push(value) } },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
      {
        provide: CatalogueService,
        useValue: {
          list: async () => {
            catalogueReads += 1;
            return [
              { sku: 'CIDRE-02', name: 'Cidre brut offert', categoryId: 'boissons' },
              // Vendu en ligne, à tout le monde.
              {
                sku: 'CIDRE-01',
                name: 'Cidre brut',
                categoryId: 'boissons',
                visibleToPro: true,
                visibleToPublic: true,
              },
            ];
          },
        },
      },
      {
        provide: GiftOffersService,
        useValue: {
          create: async (payload: GiftOfferPayload, key: string) => {
            sent.push({ gesture: 'create', payload });
            keys.push(key);
            await answer();
            return { id: 'offer-1' };
          },
          edit: (_id: string, payload: GiftOfferPayload) => {
            sent.push({ gesture: 'edit', payload });
            return answer();
          },
          archive: () => {
            sent.push({ gesture: 'archive' });
            return answer();
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(GiftOfferDialog);
  fixture.componentRef.setInput('data', data);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    dialog: fixture.componentInstance,
    root,
    closed,
    sent,
    keys,
    reads: () => catalogueReads,
  };
}

const operations = [commerceOperation()];

function fill(dialog: GiftOfferDialog): void {
  dialog['pick']('CIDRE-02');
  dialog['draft'].update((draft) => ({
    ...draft,
    rule: 'per_item' as const,
    orderLimit: 500,
    audience: 'public' as const,
    operationKey: 'noel-2026',
    startDay: '2026-12-26',
    startTime: '06:30',
    endless: true,
  }));
}

describe('GiftOfferDialog', () => {
  it('dit que l’article vendu s’offre aussi, et ce qui manque', async () => {
    const { root, dialog } = await open({ data: { offer: null, operations } });
    expect(root.textContent).toContain('La même bouteille peut être vendue et offerte');
    expect(root.textContent).toContain('ne donne pas droit au cadeau');
    expect(root.textContent).not.toContain('déclinaison');
    expect(root.textContent).toContain("Choisissez l'article offert.");
    expect(dialog['canSave']()).toBe(false);
    expect(root.querySelector('fold-danger-zone')).toBeNull();
  });

  it('crée l’offre saisie et ferme', async () => {
    const { dialog, sent, closed } = await open({ data: { offer: null, operations } });
    fill(dialog);
    await dialog['submit']();
    expect(sent).toEqual([
      {
        gesture: 'create',
        payload: {
          itemSku: 'CIDRE-02',
          rule: 'per_item',
          orderLimit: 500,
          maxGifts: null,
          audience: 'public',
          operationKey: 'noel-2026',
          startsAt: '2026-12-26T05:30:00.000Z',
          endsAt: null,
        },
      },
    ]);
    expect(closed).toEqual(['created']);
  });

  it('un refus se montre tel quel, dialogue ouvert, et le réessai garde sa clé', async () => {
    const { fixture, dialog, root, closed, keys } = await open({
      data: { offer: null, operations },
      refuse: true,
    });
    fill(dialog);
    await dialog['submit']();
    await fixture.whenStable();
    expect(root.textContent).toContain(NO_ELIGIBLE);
    expect(closed).toEqual([]);
    await dialog['submit']();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('engagée : article et règle grisés, avec la raison, sans lire le catalogue', async () => {
    const { root, dialog, reads } = await open({ data: { offer: giftOffer(), operations } });
    expect(root.textContent).toContain('137 commandes portent déjà ce cadeau');
    expect(root.textContent).toContain('mettez cette offre en pause');
    expect(root.querySelector('app-storefront-product-picker')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('fold-input input')?.disabled).toBe(true);
    expect(dialog['fields'].rule().disabled()).toBe(true);
    expect(dialog['fields'].orderLimit().disabled()).toBe(false);
    expect(reads()).toBe(0);
  });

  it('pas encore engagée : l’article et la règle se changent', async () => {
    const offer = giftOffer({ tally: NOTHING_GIVEN });
    const { root, dialog, sent } = await open({ data: { offer, operations } });
    expect(root.querySelector('app-storefront-product-picker')).not.toBeNull();
    expect(dialog['fields'].rule().disabled()).toBe(false);
    // L'article vendu est dans la liste, et son choix part au serveur.
    expect(dialog['products']().map(({ sku }) => sku)).toEqual(['CIDRE-02', 'CIDRE-01']);
    dialog['pick']('CIDRE-01');
    expect(dialog['canSave']()).toBe(true);
    await dialog['submit']();
    expect(sent[0]).toMatchObject({ gesture: 'edit', payload: { itemSku: 'CIDRE-01' } });
  });

  it('Enregistrer ne s’ouvre que si quelque chose a changé', async () => {
    const { dialog, sent, closed } = await open({ data: { offer: giftOffer(), operations } });
    expect(dialog['canSave']()).toBe(false);
    dialog['draft'].update((draft) => ({ ...draft, maxGifts: 600 }));
    expect(dialog['canSave']()).toBe(true);
    await dialog['submit']();
    expect(sent[0]?.payload?.maxGifts).toBe(600);
    expect(closed).toEqual(['edited']);
  });

  it('archive, et garde le dialogue ouvert sur un refus', async () => {
    const done = await open({ data: { offer: giftOffer(), operations } });
    expect(done.root.textContent).toContain('Les commandes servies gardent leur cadeau');
    await done.dialog['archive']();
    expect(done.closed).toEqual(['archived']);
    TestBed.resetTestingModule();
    const refused = await open({ data: { offer: giftOffer(), operations }, refuse: true });
    await refused.dialog['archive']();
    expect(refused.closed).toEqual([]);
    expect(refused.dialog['archiveRefusal']()).toBe(NO_ELIGIBLE);
  });

  it('sans le droit de lire le catalogue ni les opérations, il le dit', async () => {
    const { root, reads } = await open({
      data: { offer: null, operations: null },
      granted: [],
    });
    expect(root.textContent).toContain('le droit de lire le catalogue publié');
    expect(root.textContent).toContain("Les opérations n'ont pas pu être lues");
    expect(reads()).toBe(0);
  });
});
