import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { ProductionSettingsView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ProductionSettingsService } from '../../production-settings.service';
import { PlanArrestDialog } from './plan-arrest-dialog/plan-arrest-dialog';
import { automaticCloseLabel, PlanClosePage } from './plan-close-page';

const FAR_DAY = '2999-12-25';

interface Wire {
  view: ProductionSettingsView;
  added: string[];
  removed: string[];
  refuse: string | null;
}

let wire: Wire;

/** Le dialogue, enregistré aussitôt ouvert. */
const openPanel = vi.fn(() => ({ closed: Promise.resolve(true) }));

beforeEach(() => openPanel.mockClear());

function refusal(message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { code: 'x', message } });
}

async function boot(canWrite = true): Promise<ComponentFixture<PlanClosePage>> {
  wire = {
    view: {
      automaticClose: { daysBefore: 1, time: '23:00' },
      closedDays: [FAR_DAY],
      tranches: { mode: 'fixed', fixedTranches: [] },
    },
    added: [],
    removed: [],
    refuse: null,
  };
  const gate = (): Promise<void> =>
    wire.refuse === null ? Promise.resolve() : Promise.reject(refusal(wire.refuse));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlanClosePage],
    providers: [
      {
        provide: ProductionSettingsService,
        useValue: {
          settings: () => Promise.resolve(wire.view),
          addClosedDay: (date: string) => {
            wire.added.push(date);
            return gate();
          },
          removeClosedDay: (date: string) => {
            wire.removed.push(date);
            return gate();
          },
        } satisfies Partial<Record<keyof ProductionSettingsService, unknown>>,
      },
      provideRouter([]),
      { provide: FoldPanelHostService, useValue: { open: openPanel } },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: string) => canWrite || !permission.endsWith(':write'),
        } satisfies Pick<PermissionsStore, 'can'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(PlanClosePage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<PlanClosePage>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}

function emit(
  fixture: ComponentFixture<PlanClosePage>,
  selector: string,
  event: string,
  value: unknown = undefined,
): void {
  fixture.debugElement.query(By.css(selector)).triggerEventHandler(event, value);
  fixture.detectChanges();
}

function click(fixture: ComponentFixture<PlanClosePage>, selector: string): void {
  const button = fixture.nativeElement.querySelector(selector) as HTMLButtonElement;
  button.click();
}

const has = (fixture: ComponentFixture<PlanClosePage>, selector: string): boolean =>
  fixture.nativeElement.querySelector(selector) !== null;

const textOf = (fixture: ComponentFixture<PlanClosePage>, selector: string): string =>
  (fixture.nativeElement.querySelector(selector) as HTMLElement | null)?.textContent
    ?.replace(/\s+/gu, ' ')
    .trim() ?? '';

async function reread(
  fixture: ComponentFixture<PlanClosePage>,
  change: Partial<ProductionSettingsView>,
): Promise<void> {
  wire.view = { ...wire.view, ...change };
  await fixture.componentInstance['settings'].reload();
  fixture.detectChanges();
}

describe('Production › Réglages — qui arrête le plan', () => {
  it('sans réglage lu, dit automatique et propose de modifier', async () => {
    const fixture = await boot();
    expect(textOf(fixture, '[data-arrest-row]')).toContain('Automatique, à l’heure limite');
    expect(has(fixture, '[data-fallback-row]')).toBe(false);
    expect(has(fixture, '[data-edit-arrest]')).toBe(true);
  });

  it('en manuel, dit le secours et ne parle plus d’arrêt automatique', async () => {
    const fixture = await boot();
    await reread(fixture, {
      planArrest: { mode: 'manual', fallback: { daysBefore: 0, time: '04:00' } },
    });
    expect(textOf(fixture, '[data-arrest-row]')).toContain('Manuel, par une personne');
    expect(textOf(fixture, '[data-fallback-row]')).toContain('Le jour même à 4 h');
    expect(textOf(fixture, '[data-manual-close]')).toContain('la veille, 23 h');
    expect(has(fixture, '[data-automatic-close]')).toBe(false);
  });

  it('un secours réglé avant l’heure d’arrêt se lit à l’heure d’arrêt', async () => {
    const fixture = await boot();
    await reread(fixture, {
      planArrest: { mode: 'manual', fallback: { daysBefore: 1, time: '20:00' } },
    });
    expect(textOf(fixture, '[data-fallback-row]')).toContain('La veille à 23 h');
    expect(textOf(fixture, '[data-fallback-row]')).toContain('Réglé la veille à 20 h');
  });

  it('sans heure limite, ne propose pas le manuel et dit pourquoi', async () => {
    const fixture = await boot();
    await reread(fixture, { automaticClose: null });
    expect(has(fixture, '[data-edit-arrest]')).toBe(false);
    expect(textOf(fixture, '[data-no-cutoff]')).toContain('l’arrêt manuel ne peut pas être choisi');
  });

  it('relit les réglages après un enregistrement', async () => {
    const fixture = await boot();
    wire.view = {
      ...wire.view,
      planArrest: { mode: 'manual', fallback: { daysBefore: 0, time: '04:00' } },
    };
    click(fixture, '[data-edit-arrest]');
    await settle(fixture);

    expect(openPanel).toHaveBeenCalledWith(PlanArrestDialog, {
      data: { arrest: { mode: 'automatic' }, planStop: { daysBefore: 1, time: '23:00' } },
    });
    expect(textOf(fixture, '[data-arrest-row]')).toContain('Manuel');
  });
});

describe('Production › Réglages — l’heure d’arrêt, en lecture', () => {
  it('dit l’arrêt automatique à l’heure limite, avec le lien pour la régler', async () => {
    const fixture = await boot();
    const callout = fixture.nativeElement.querySelector('[data-automatic-close]') as HTMLElement;

    expect(callout.textContent).toContain(
      'Arrêt automatique : la veille, 23 h (rattrapage compris)',
    );
    const link = callout.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/reglages/commandes/heure-limite');
  });

  it('ne règle pas l’heure d’arrêt ici : ni heure, ni enregistrement sur la page', async () => {
    const fixture = await boot();

    expect(has(fixture, '[data-close-at]')).toBe(false);
    expect(has(fixture, '[data-alert-at]')).toBe(false);
    expect(has(fixture, '[data-save-close]')).toBe(false);
  });

  it('prévient quand aucune heure limite n’est posée', async () => {
    const fixture = await boot();
    wire.view = { ...wire.view, automaticClose: null };
    await fixture.componentInstance['settings'].reload();
    fixture.detectChanges();

    expect(has(fixture, '[data-no-cutoff]')).toBe(true);
    expect(has(fixture, '[data-automatic-close]')).toBe(false);
  });

  it.each([
    [{ daysBefore: 1, time: '23:00' }, 'la veille, 23 h (rattrapage compris)'],
    [{ daysBefore: 1, time: '21:30' }, 'la veille, 21 h 30 (rattrapage compris)'],
    [{ daysBefore: 0, time: '00:30' }, 'le jour même, 0 h 30 (rattrapage compris)'],
    [{ daysBefore: 2, time: '12:00' }, '2 jours avant, 12 h (rattrapage compris)'],
  ])('dit %o « %s »', (close, label) => {
    expect(automaticCloseLabel(close)).toBe(label);
  });
});

describe('Production › Réglages — les jours fermés', () => {
  it('ajoute un jour à venir', async () => {
    const fixture = await boot();
    emit(fixture, '[data-new-day]', 'valueChange', '2999-01-02');
    click(fixture, '[data-add-day]');
    await settle(fixture);
    expect(wire.added).toEqual(['2999-01-02']);
  });

  it('refuse d’ajouter un jour passé', async () => {
    const fixture = await boot();
    emit(fixture, '[data-new-day]', 'valueChange', '2000-01-02');
    const button = fixture.nativeElement.querySelector('[data-add-day]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('retire un jour par sa croix', async () => {
    const fixture = await boot();
    expect(fixture.nativeElement.querySelectorAll('[data-closed-day]').length).toBe(1);
    emit(fixture, '[data-remove-day]', 'clicked');
    await settle(fixture);
    expect(wire.removed).toEqual([FAR_DAY]);
  });
});

describe('Production › Réglages — sans droit d’écriture', () => {
  it('montre tout et ne propose aucun geste', async () => {
    const fixture = await boot(false);
    expect(has(fixture, '[data-automatic-close]')).toBe(true);
    expect(has(fixture, '[data-closed-day]')).toBe(true);
    expect(has(fixture, '[data-remove-day]')).toBe(false);
    expect(has(fixture, '[data-add-day]')).toBe(false);
    expect(has(fixture, '[data-edit-arrest]')).toBe(false);
  });
});
