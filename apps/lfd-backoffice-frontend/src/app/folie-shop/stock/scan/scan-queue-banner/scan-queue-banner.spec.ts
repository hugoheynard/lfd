import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { DurableDouble, httpError, ServerDouble } from '../__tests__/scan-doubles';
import { MemoryScanQueueStore } from '../data/memory-scan-queue.store';
import { ScanSession } from '../data/scan-session';
import { ScanQueueBanner } from './scan-queue-banner';

let session: ScanSession;

async function render(refuse: unknown, store: MemoryScanQueueStore = new DurableDouble()) {
  const server = new ServerDouble();
  server.next.push({ refuse });
  session = new ScanSession(store, {
    sessionId: 's',
    user: { id: 'u1', name: 'Ana Petit' },
    send: server.send,
    sent: () => undefined,
  });
  await session.start();
  const fixture = TestBed.createComponent(ScanQueueBanner);
  fixture.componentRef.setInput('session', session);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  const scan = async (): Promise<void> => {
    await session.record('A', {});
    await settled(fixture);
  };
  return { fixture, banner: fixture.componentInstance, root, server, scan };
}

afterEach(() => session.close());

describe('ScanQueueBanner', () => {
  it('dit toujours le réseau et ce qui attend', async () => {
    const { fixture, root, scan } = await render(httpError(0));
    expect(root.textContent).toContain('En ligne');
    expect(root.textContent).toContain('aucune lecture en attente');
    await scan();
    expect(root.textContent).toContain('Serveur injoignable');
    expect(root.textContent).toContain('1 lecture en attente');
    window.dispatchEvent(new Event('offline'));
    await settled(fixture);
    expect(root.textContent).toContain('Hors ligne');
    expect(root.textContent).toContain('Continuez à scanner');
    window.dispatchEvent(new Event('online'));
  });

  it('un refus montre les mots du serveur, les lectures gardées et les deux sorties', async () => {
    const { fixture, banner, root, server, scan } = await render(
      httpError(409, 'Déjà validée : corrigez par un inventaire.'),
    );
    await scan();
    expect(root.textContent).toContain('Déjà validée : corrigez par un inventaire.');
    expect(root.textContent).toContain('Ana Petit');
    expect(root.querySelector('[data-discard]')).not.toBeNull();
    await banner.retry();
    await settled(fixture);
    expect(server.counted).toEqual(['A']);
    expect(root.querySelector('[data-discard]')).toBeNull();
  });

  it('sans garde durable, le dit', async () => {
    const { root } = await render(httpError(0), new MemoryScanQueueStore());
    expect(root.querySelector('[data-not-durable]')).not.toBeNull();
  });
});
