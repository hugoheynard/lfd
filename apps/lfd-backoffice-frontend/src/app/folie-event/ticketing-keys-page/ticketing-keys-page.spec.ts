import { TestBed } from '@angular/core/testing';
import type { FolieEventTicketingKeysView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { ticketingKey, ticketingRing } from '../__tests__/ticketing-key-fixtures';
import { TicketingKeysService } from '../data/ticketing-keys.service';
import { TicketingKeysPage } from './ticketing-keys-page';

const VIEW: FolieEventTicketingKeysView = {
  rings: [
    ticketingRing({ canSign: false, keys: [ticketingKey({ state: 'unreadable' })] }),
    ticketingRing({ purpose: 'access_link' }),
  ],
};

async function render(granted: StaffPermission = 'folie_event_keys:write', firstReads = true) {
  const read = vi.fn(async () => VIEW);
  if (!firstReads) {
    read.mockRejectedValueOnce(new Error('réseau'));
  }
  const rotate = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      permissions(granted),
      { provide: TicketingKeysService, useValue: { read, rotate } },
    ],
  });
  const fixture = TestBed.createComponent(TicketingKeysPage);
  const root = fixture.nativeElement as HTMLElement;
  const refresh = async () => {
    await settle();
    await fixture.whenStable();
  };
  await fixture.whenStable();
  await refresh();
  const click = async (selector: string) => {
    root.querySelector<HTMLElement>(selector)?.click();
    await refresh();
  };
  return { root, read, rotate, click };
}

describe('TicketingKeysPage', () => {
  it('montre les deux usages ; lire seulement ne donne aucun geste', async () => {
    const { root } = await render('folie_event_keys:read');
    expect(root.textContent).toContain('Le QR des billets');
    expect(root.textContent).toContain('Les liens envoyés par e-mail');
    expect(root.querySelector('[data-create], [data-rotate], [data-withdraw]')).toBeNull();
  });

  it('une panne se dit, et se réessaie', async () => {
    const { root, click } = await render('folie_event_keys:write', false);
    expect(root.querySelector('app-fe-ticketing-key-card')).toBeNull();
    await click('[data-retry]');
    expect(root.querySelectorAll('app-fe-ticketing-key-card')).toHaveLength(2);
  });

  it('relit après un geste, même refusé, et garde le refus à l’écran', async () => {
    const { root, read, rotate, click } = await render();
    rotate.mockRejectedValueOnce(refusal('Refusé par le serveur.'));
    read.mockRejectedValueOnce(new Error('réseau'));
    await click('[data-create]');
    expect(read).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Refusé par le serveur.');
    expect(root.querySelector('[data-stale]')).not.toBeNull();
    await click('[data-reload]');
    expect(root.querySelector('[data-stale]')).toBeNull();
    expect(root.querySelector('[data-refusal]')).not.toBeNull();
  });
});
