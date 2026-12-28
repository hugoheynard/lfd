import { TestBed } from '@angular/core/testing';
import type { FolieEventEventStatus, FolieEventSentMessageView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { TicketingService } from '../data/ticketing.service';
import { EventMessagesCard } from './event-messages-card';

const SENT: FolieEventSentMessageView = {
  id: 'm_1',
  sessionId: 's_1',
  fr: { subject: 'Portes à 20 h', body: 'Bonjour.' },
  en: null,
  sentAt: '2030-01-10T21:00:00.000Z',
  sentBy: 'Marie Blanc',
  requested: 40,
  finishedAt: null,
};

async function render(status: FolieEventEventStatus, canWrite = true) {
  const messages = vi.fn(async (_id: string) => [
    SENT,
    { ...SENT, id: 'm_0', sentBy: null, finishedAt: SENT.sentAt },
  ]);
  const open = vi.fn(() => ({ closed: Promise.resolve(true) }));
  TestBed.configureTestingModule({
    providers: [
      { provide: TicketingService, useValue: { messages } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(EventMessagesCard);
  fixture.componentRef.setInput('event', event({ status }));
  fixture.componentRef.setInput('canWrite', canWrite);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, redraw, messages, open };
}

describe('EventMessagesCard', () => {
  it('dit qui a écrit, et où en est l’envoi', async () => {
    const { root } = await render('published');
    const [going, done] = [...root.querySelectorAll('[data-message]')].map(plain);
    expect(going).toContain('Marie Blanc');
    expect(going).toContain('40 e-mails pour l’instant');
    expect(done).toContain('n’est plus dans l’équipe');
    expect(done).not.toContain('pour l’instant');
  });

  it('n’écrit que pour une soirée en ligne, avec le droit', async () => {
    expect((await render('draft')).root.querySelector('[data-write]')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render('published', false)).root.querySelector('[data-write]')).toBeNull();
  });

  it('un message envoyé relit la liste ; une panne se réessaie', async () => {
    const { card, root, redraw, messages } = await render('paused');
    await card.write();
    expect(messages).toHaveBeenCalledTimes(2);
    messages.mockRejectedValueOnce(refusal('Panne.'));
    await card.load();
    await redraw();
    expect(root.querySelector('[data-retry]')).not.toBeNull();
  });
});
