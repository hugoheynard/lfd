import { inputBinding, outputBinding } from '@angular/core';
import type { FolieEventCelebrationView } from '@lfd/folie-event-contracts';

import { mount } from '../../../shared/table/table-testing';
import { CelebrationNote } from './celebration-note';

const URL = '/api/lfd/folie-event/public/tickets/table/celebration';
const PARTY: FolieEventCelebrationView = {
  kind: 'birthday',
  note: '40 ans',
  ticketId: 't1',
  surprise: true,
};

function open(celebration: FolieEventCelebrationView | null, isOpen = true) {
  const changed = vi.fn();
  const screen = mount(CelebrationNote, [
    inputBinding('token', () => 'jeton'),
    inputBinding('celebration', () => celebration),
    inputBinding('guests', () => [{ ticketId: 't1', label: 'Léo' }]),
    inputBinding('open', () => isOpen),
    outputBinding('changed', changed),
  ]);
  return { ...screen, changed };
}

describe('on fête quelque chose ?', () => {
  it('« autre chose » demande un détail', async () => {
    const { host, http, click, type } = open(null);
    await click('[data-celebrate]');
    expect(host.textContent).toContain('N’écrivez pas d’allergie ici');
    expect(host.textContent).toContain('une information, pas une commande');
    await click('[data-choice="other"]');
    const save = () => host.querySelector<HTMLButtonElement>('[data-save-celebration]');
    expect(save()?.disabled).toBe(true);
    await type('textarea', 'Un départ en retraite');
    await click('[data-save-celebration]');
    expect(http.expectOne(URL).request.body).toEqual({
      kind: 'other',
      note: 'Un départ en retraite',
      ticketId: null,
      surprise: false,
    });
  });

  it('montre à l’acheteur ce qu’il a noté, et le reprend pour le changer', async () => {
    const { host, click } = open(PARTY);
    const noted = host.querySelector('[data-noted]')?.textContent ?? '';
    expect(noted).toContain('Un anniversaire · Léo');
    expect(noted).toContain('les convives n’en voient rien');
    await click('[data-celebrate]');
    expect(host.querySelector('textarea')?.value).toBe('40 ans');
    expect(host.querySelector('[data-surprise-help]')?.textContent).toContain(
      'ne partagez pas le lien de vos billets',
    );
  });

  it('se retire après confirmation', async () => {
    const { http, click, press, changed, settled } = open(PARTY);
    await click('[data-uncelebrate]');
    http.expectNone(URL);
    await press('Retirer');
    const sent = http.expectOne(URL);
    expect(sent.request.method).toBe('DELETE');
    sent.flush(null);
    await settled();
    expect(changed).toHaveBeenCalled();
  });

  it('la date limite passée, se lit seulement', () => {
    expect(open(PARTY, false).host.querySelector('button')).toBeNull();
  });
});
