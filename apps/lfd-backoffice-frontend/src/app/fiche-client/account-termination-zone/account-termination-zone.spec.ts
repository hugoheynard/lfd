import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AccountTerminationZone } from './account-termination-zone';

function render(pausable: boolean) {
  const fixture = TestBed.createComponent(AccountTerminationZone);
  fixture.componentRef.setInput('pausable', pausable);
  const gestures: string[] = [];
  fixture.componentInstance.suspend.subscribe(() => gestures.push('suspend'));
  fixture.componentInstance.terminate.subscribe(() => gestures.push('terminate'));
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const click = (label: string): void => {
    [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)?.click();
    fixture.detectChanges();
  };
  return { host, gestures, click };
}

describe('AccountTerminationZone', () => {
  it('ne résilie qu’après confirmation', () => {
    const { gestures, click } = render(false);

    click('Résilier le compte');
    expect(gestures).toEqual([]);

    click('Confirmer la résiliation');
    expect(gestures).toEqual(['terminate']);
  });

  it('n’offre la pause que si on la lui confie', () => {
    expect(render(false).host.textContent).not.toContain('Mettre en pause');

    const { gestures, click } = render(true);
    click('Mettre en pause');
    click('Confirmer la pause');
    expect(gestures).toEqual(['suspend']);
  });
});
