import { TestBed } from '@angular/core/testing';
import type {
  FolieEventMessageAudienceView,
  WriteFolieEventMessagePayload,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { plain } from '../__tests__/refund-fixtures';
import { TicketingService } from '../data/ticketing.service';
import { WriteMessagePanel } from './write-message-panel';

const SESSION = {
  id: 's_1',
  day: '2030-01-10',
  startTime: '22:00',
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 100,
  startsAt: '2030-01-10T21:00:00.000Z',
  endsAt: '2030-01-11T01:00:00.000Z',
  exceedsVenue: false,
};
const TEXT = { subject: 'Portes à 20 h', body: 'Bonjour.' };

async function render(audience: Partial<FolieEventMessageAudienceView> = {}) {
  const messageAudience = vi.fn(async (_id: string, _sessionId: string) => ({
    addresses: 1300,
    inEnglish: 12,
    perHour: 1200,
    ...audience,
  }));
  const sendMessage = vi.fn(
    async (_id: string, _payload: WriteFolieEventMessagePayload, _key: string) => ({ id: 'm_1' }),
  );
  const testMessage = vi.fn(
    async (_id: string, _payload: WriteFolieEventMessagePayload, _key: string) => undefined,
  );
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      notifyDouble().provider,
      { provide: TicketingService, useValue: { messageAudience, sendMessage, testMessage } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(WriteMessagePanel);
  fixture.componentRef.setInput('data', {
    event: event({ status: 'published', sessions: [SESSION] }),
  });
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  return {
    panel: fixture.componentInstance,
    root,
    redraw,
    sendMessage,
    testMessage,
    close,
    messageAudience,
  };
}

describe('WriteMessagePanel', () => {
  it('dit à combien d’adresses, en combien de temps, et qui le lira en français faute d’anglais', async () => {
    const { root } = await render();
    const text = plain(root.querySelector('[data-audience]'));
    expect(text).toContain('adresses, en 2 heures environ');
    expect(text).toContain('ont pris leur billet en anglais et le recevront en français');
  });

  it('ne part qu’au second clic, et une seule fois', async () => {
    const { panel, root, redraw, sendMessage, close } = await render();
    panel.subject.set(` ${TEXT.subject} `);
    panel.body.set(TEXT.body);
    await redraw();
    await panel.submit();
    await redraw();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(root.querySelector('[data-confirm]')).not.toBeNull();
    // On relit ce qui partira, à la place du formulaire ; « Modifier » le rend tel quel.
    expect(plain(root)).toContain(TEXT.body);
    expect(root.querySelector('fold-textarea')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-back]')?.click();
    await redraw();
    expect(root.querySelector('textarea')?.value).toBe(TEXT.body);
    expect(sendMessage).not.toHaveBeenCalled();
    await panel.submit();
    await panel.submit();
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(
      'ev_1',
      { sessionId: 's_1', fr: TEXT, en: null },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('un texte retouché après « Envoyer » se confirme de nouveau', async () => {
    const { panel, redraw, sendMessage } = await render();
    panel.subject.set(TEXT.subject);
    panel.body.set(TEXT.body);
    await redraw();
    await panel.submit();
    panel.body.set('Autre chose.');
    await redraw();
    await panel.submit();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('signale la langue incomplète, une fois le français commencé', async () => {
    const { redraw, panel, root } = await render();
    const said = async () => {
      await redraw();
      return root.querySelector('app-lang-switch')?.textContent ?? '';
    };
    expect(await said()).not.toContain('manque');
    panel.subject.set('Portes à 20 h');
    expect(await said()).toContain('en français');
    panel.body.set('Bonjour.');
    expect(await said()).toContain('L’anglais manque');
    panel.englishSubject.set('Doors at 8');
    expect(await said()).toContain('en anglais');
    panel.englishBody.set('Hello.');
    expect(await said()).not.toContain('manque');
  });

  it('l’anglais est entier ou absent', async () => {
    const { panel } = await render();
    panel.subject.set(TEXT.subject);
    panel.body.set(TEXT.body);
    panel.englishSubject.set('Doors at 8');
    expect(panel.payload()).toBeNull();
    panel.englishBody.set('Hello.');
    expect(panel.payload()?.en).toEqual({ subject: 'Doors at 8', body: 'Hello.' });
  });

  it('l’essai part sans rien envoyer aux inscrits, même s’il n’y a personne', async () => {
    const { panel, redraw, sendMessage, testMessage } = await render({ addresses: 0 });
    panel.subject.set(TEXT.subject);
    panel.body.set(TEXT.body);
    await redraw();
    expect(panel.canSend()).toBe(false);
    await panel.test();
    expect(testMessage).toHaveBeenCalledOnce();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('un refus se lit, et le panneau reste ouvert', async () => {
    const { panel, root, redraw, sendMessage, close } = await render();
    sendMessage.mockRejectedValueOnce(refusal('Trop long.'));
    panel.subject.set(TEXT.subject);
    panel.body.set(TEXT.body);
    await redraw();
    await panel.submit();
    await panel.submit();
    await redraw();
    expect(plain(root.querySelector('[data-refusal]'))).toContain('Trop long.');
    expect(close).not.toHaveBeenCalled();
  });
});
