import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PayerMeansToConfirm } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PayerCollectionMeansService } from '../../../../fiche-client/facturation/payer-collection-means.service';
import { MeansToConfirmCard } from './means-to-confirm-card';

async function render(read: () => Promise<readonly PayerMeansToConfirm[]>): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [MeansToConfirmCard],
    providers: [
      provideRouter([]),
      { provide: PayerCollectionMeansService, useValue: { toConfirm: read } },
    ],
  });
  const fixture = TestBed.createComponent(MeansToConfirmCard);
  fixture.componentRef.setInput('entityId', 'le1');
  await fixture.whenStable();
  return fixture.nativeElement;
}

describe('MeansToConfirmCard', () => {
  it('compte les clients et mène à l’onglet Facturation de chacun', async () => {
    const host = await render(() => Promise.resolve([{ companyId: 'c1', name: 'Le Muet' }]));
    expect(host.textContent).toContain('1 client au compte a un moyen à confirmer');
    expect(host.querySelector('a')?.getAttribute('href')).toBe(
      '/comptes-clients/c1/informations?onglet=facturation-paiement',
    );
  });

  it('se tait quand tout est confirmé, et dit une lecture qui échoue', async () => {
    expect((await render(() => Promise.resolve([]))).textContent?.trim()).toBe('');
    TestBed.resetTestingModule();
    const failed = await render(() => Promise.reject(new Error('panne')));
    expect(failed.querySelector('[data-means-unread]')).not.toBeNull();
  });
});
