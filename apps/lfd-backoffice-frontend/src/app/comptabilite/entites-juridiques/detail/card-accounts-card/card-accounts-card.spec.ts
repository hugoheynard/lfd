import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { CardAccountView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { CardAccountsService } from '../../../card-accounts.service';
import { CardAccountsCard } from './card-accounts-card';

const FREE: CardAccountView = { account: 'folie-event', ready: true, entities: [] };
const LINKED: CardAccountView = {
  ...FREE,
  entities: [{ legalEntityId: 'le1', linkedAt: '2030-01-10T10:00:00.000Z' }],
};

const plain = (element: Element | null): string =>
  (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();

async function render(
  accounts: readonly CardAccountView[],
  { canWrite = true, archived = false } = {},
) {
  const list = vi.fn(async () => accounts);
  const link = vi.fn(async (_account: string, _entity: string) => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: CardAccountsService, useValue: { list, link } },
      { provide: NotifyService, useValue: { success: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CardAccountsCard);
  fixture.componentRef.setInput('legalEntityId', 'le1');
  fixture.componentRef.setInput('name', 'La Folie Douce');
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('archived', archived);
  const redraw = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, redraw, list, link };
}

describe('CardAccountsCard', () => {
  it('dit depuis quand un compte prêt encaisse pour cette société', async () => {
    const { root } = await render([LINKED]);
    expect(plain(root)).toContain('il encaisse pour cette société depuis le 10 janvier 2030');
    expect(root.querySelector('[data-not-ready], [data-link]')).toBeNull();
  });

  it('un compte rattaché mais pas prêt dit qui prévenir', async () => {
    const { root } = await render([{ ...LINKED, ready: false }]);
    expect(plain(root.querySelector('[data-not-ready]'))).toContain(
      'Ses clés ne sont pas posées sur le serveur : prévenez l’équipe technique',
    );
    expect(plain(root)).not.toContain('il encaisse pour cette société');
  });

  it('le rattachement à une autre société ne compte pas pour celle-ci', async () => {
    const { root } = await render([
      { ...FREE, entities: [{ legalEntityId: 'le2', linkedAt: '2030-01-10T10:00:00.000Z' }] },
    ]);
    expect(plain(root)).toContain('Il n’encaisse pas pour cette société.');
  });

  it('ne rattache qu’une fois confirmé, puis se relit', async () => {
    const { fixture, root, redraw, link, list } = await render([FREE]);
    root.querySelector<HTMLButtonElement>('[data-link]')?.click();
    await redraw();
    expect(link).not.toHaveBeenCalled();
    expect(plain(root)).toContain('à La Folie Douce ? Ça ne se retire pas.');
    fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed', '');
    await redraw();
    expect(link).toHaveBeenCalledExactlyOnceWith('folie-event', 'le1');
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('ni bouton ni envoi pour une société archivée ou sans le droit', async () => {
    for (const closed of [{ archived: true }, { canWrite: false }]) {
      const { card, root, link } = await render([FREE], closed);
      expect(root.querySelector('[data-link]')).toBeNull();
      await card.link('folie-event');
      expect(link).not.toHaveBeenCalled();
      TestBed.resetTestingModule();
    }
  });

  it('garde un refus à l’écran ; un échec de lecture se réessaie', async () => {
    const { card, root, redraw, link, list } = await render([FREE]);
    link.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { message: 'Société archivée.' } }),
    );
    await card.link('folie-event');
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Société archivée.');
    list.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    await card.load();
    await redraw();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-account]')).not.toBeNull();
  });
});
