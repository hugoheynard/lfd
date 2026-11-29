import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  HandoverAdjustmentReasonCode,
  OpenStopView,
  StopAdjustmentOutcome,
} from '@lfd/contracts';
import {
  FoldDateComponent,
  FoldListboxComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  FoldTimeComponent,
} from 'fold-ng';
import { afterEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../../api/api-config';
import { StopAdjustmentDialog } from './stop-adjustment-dialog';

/**
 * Ce que ces cas tiennent : l'issue ne propose que ce qui dit vrai de la
 * commande (une seule, et d'office, quand elle est déjà retirée ou annulée),
 * l'heure ne se demande que pour une remise et se borne au départ et à
 * maintenant, « Autre » sans texte ne s'envoie pas, la phrase dit ce que
 * l'issue fera, l'envoi porte la clé d'intention de l'arrêt (gardée sur un
 * réessai) et le refus du serveur s'affiche tel quel, dialogue ouvert.
 *
 * L'instant présent est injecté : aucune date n'est comparée au mur. Le
 * départ n'est comparé qu'à lui et à cet instant injecté.
 */
const NOW = new Date('2026-11-29T10:00:00.000Z');
/** 7 h 12 à Paris, le 28 novembre. */
const DEPARTED_AT = '2026-11-28T06:12:00.000Z';

const stop = (over: Partial<OpenStopView> = {}): OpenStopView => ({
  stopId: 'stop_1',
  roundId: 'round_1',
  vehicleName: 'Kangoo',
  passage: 1,
  serviceDay: '2026-11-28',
  departedAt: DEPARTED_AT,
  returnedAt: null,
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  customerLabel: 'Café des Arts',
  address: '12 rue du Test, 73150 Val d’Isère',
  orderState: 'open',
  ...over,
});

const URL = `${B2B_API_BASE}/admin/accounting/adjustments/stops/stop_1`;

interface Harness {
  readonly fixture: ComponentFixture<StopAdjustmentDialog>;
  readonly http: HttpTestingController;
  readonly closed: { value: unknown };
}

function open(view: OpenStopView = stop()): Harness {
  const closed: { value: unknown } = { value: 'open' };
  TestBed.configureTestingModule({
    imports: [StopAdjustmentDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => (closed.value = value) } },
    ],
  });
  const fixture = TestBed.createComponent(StopAdjustmentDialog);
  fixture.componentRef.setInput('data', { stop: view, now: NOW });
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController), closed };
}

function text(fixture: ComponentFixture<StopAdjustmentDialog>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function submitButton(fixture: ComponentFixture<StopAdjustmentDialog>): HTMLButtonElement {
  return fixture.debugElement.query(By.css('[data-adjustment-submit]'))
    .nativeElement as HTMLButtonElement;
}

function outcomeListbox(
  fixture: ComponentFixture<StopAdjustmentDialog>,
): FoldListboxComponent<StopAdjustmentOutcome> {
  return fixture.debugElement.query(By.css('[data-stop-outcome]'))
    .componentInstance as FoldListboxComponent<StopAdjustmentOutcome>;
}

function chooseOutcome(
  fixture: ComponentFixture<StopAdjustmentDialog>,
  outcome: StopAdjustmentOutcome,
): void {
  outcomeListbox(fixture).selectionChange.emit(outcome);
  fixture.detectChanges();
}

function chooseReason(
  fixture: ComponentFixture<StopAdjustmentDialog>,
  code: HandoverAdjustmentReasonCode,
): void {
  const listbox = fixture.debugElement.query(By.css('[data-adjustment-reason-code]'))
    .componentInstance as FoldListboxComponent<HandoverAdjustmentReasonCode>;
  listbox.selectionChange.emit(code);
  fixture.detectChanges();
}

function setReason(fixture: ComponentFixture<StopAdjustmentDialog>, value: string): void {
  const textarea = fixture.debugElement.query(By.directive(FoldTextareaComponent))
    .componentInstance as FoldTextareaComponent;
  textarea.value.set(value);
  fixture.detectChanges();
}

function setMoment(
  fixture: ComponentFixture<StopAdjustmentDialog>,
  day: string,
  time: string,
): void {
  const date = fixture.debugElement.query(By.directive(FoldDateComponent))
    .componentInstance as FoldDateComponent;
  const clock = fixture.debugElement.query(By.directive(FoldTimeComponent))
    .componentInstance as FoldTimeComponent;
  date.value.set(day);
  clock.value.set(time);
  fixture.detectChanges();
}

function sentence(fixture: ComponentFixture<StopAdjustmentDialog>): string | null {
  const callout = fixture.debugElement.query(By.css('[data-adjustment-sentence]'));
  return callout === null ? null : ((callout.nativeElement as HTMLElement).textContent ?? '');
}

describe('StopAdjustmentDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('une commande à remettre propose la remise et le retour au dépôt, sans rien choisir', () => {
    const { fixture } = open();
    const listbox = outcomeListbox(fixture);

    expect(listbox.options()).toEqual([
      { value: 'handed_over', label: 'Remise au client' },
      { value: 'brought_back', label: 'Rapportée au dépôt' },
    ]);
    expect(listbox.value()).toBeNull();
    expect(listbox.disabled()).toBe(false);
    expect(sentence(fixture)).toBeNull();
  });

  it('une commande déjà retirée n’offre que « Déjà retirée au comptoir », choisie d’office', () => {
    const { fixture } = open(stop({ orderState: 'handed_over' }));
    const listbox = outcomeListbox(fixture);

    expect(listbox.options()).toEqual([
      { value: 'already_handed_over', label: 'Déjà retirée au comptoir' },
    ]);
    expect(listbox.value()).toBe('already_handed_over');
    expect(listbox.disabled()).toBe(true);
    expect(sentence(fixture)).toContain('L’arrêt sera fermé.');
  });

  it('une commande annulée n’offre que « Commande annulée »', () => {
    const { fixture } = open(stop({ orderState: 'cancelled' }));

    expect(outcomeListbox(fixture).options()).toEqual([
      { value: 'order_cancelled', label: 'Commande annulée' },
    ]);
    expect(sentence(fixture)).toContain('L’arrêt sera fermé.');
  });

  it('l’heure ne se demande que pour une remise', () => {
    const { fixture } = open();

    expect(fixture.debugElement.query(By.css('[data-stop-moment]'))).toBeNull();

    chooseOutcome(fixture, 'handed_over');
    expect(fixture.debugElement.query(By.css('[data-stop-moment]'))).not.toBeNull();

    chooseOutcome(fixture, 'brought_back');
    expect(fixture.debugElement.query(By.css('[data-stop-moment]'))).toBeNull();
  });

  it('une remise sans heure est datée du départ, et la phrase dit le jour de réception', () => {
    const { fixture } = open();
    chooseOutcome(fixture, 'handed_over');

    expect(sentence(fixture)).toContain(
      'Remise datée du départ de la tournée (le 28 novembre 2026 à 7 h 12), heure non connue. Elle sera reçue le 28 novembre 2026 — elle entrera dans la facture du client qui couvre ce jour, ou dans la suivante si celle-ci est déjà émise. Ce jour ne pourra plus changer.',
    );
  });

  it('une remise avec heure dit le jour saisi', () => {
    const { fixture } = open();
    chooseOutcome(fixture, 'handed_over');
    setMoment(fixture, '2026-11-28', '09:30');

    expect(sentence(fixture)).toContain('Reçue le 28 novembre 2026');
    expect(sentence(fixture)).toContain('Ce jour ne pourra plus changer.');
  });

  it('« Rapportée au dépôt » dit que la commande revient à replacer', () => {
    const { fixture } = open();
    chooseOutcome(fixture, 'brought_back');

    expect(sentence(fixture)).toContain(
      'La commande reviendra dans « à replacer » pour une prochaine tournée.',
    );
  });

  it('une heure avant le départ, ou future, se refuse avant l’envoi', () => {
    const { fixture } = open();
    chooseOutcome(fixture, 'handed_over');
    chooseReason(fixture, 'driver_offline');

    setMoment(fixture, '2026-11-28', '07:00');
    expect(text(fixture)).toContain('ne peut pas précéder le départ de la tournée');
    expect(submitButton(fixture).disabled).toBe(true);

    setMoment(fixture, '2026-11-29', '18:00');
    expect(text(fixture)).toContain('ne peut pas être dans le futur');
    expect(submitButton(fixture).disabled).toBe(true);

    setMoment(fixture, '2026-11-28', '');
    expect(fixture.debugElement.query(By.css('[data-adjustment-moment-problem]'))).not.toBeNull();
    expect(submitButton(fixture).disabled).toBe(true);
  });

  it('sans issue ou sans motif, rien ne s’envoie ; « Autre » exige son texte', () => {
    const { fixture } = open();
    expect(submitButton(fixture).disabled).toBe(true);

    chooseOutcome(fixture, 'brought_back');
    expect(submitButton(fixture).disabled).toBe(true);

    chooseReason(fixture, 'other');
    expect(submitButton(fixture).disabled).toBe(true);
    expect(text(fixture)).toContain('Obligatoire pour « Autre »');

    setReason(fixture, '   ');
    expect(submitButton(fixture).disabled).toBe(true);

    setReason(fixture, 'Client absent, marchandise rentrée');
    expect(submitButton(fixture).disabled).toBe(false);
  });

  it('une remise s’envoie avec la clé d’intention et l’heure de Paris en instant', async () => {
    const { fixture, http, closed } = open();
    chooseOutcome(fixture, 'handed_over');
    chooseReason(fixture, 'driver_offline');
    setMoment(fixture, '2026-11-28', '09:30');
    submitButton(fixture).click();

    const request = http.expectOne(URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toMatch(/\S+/);
    expect(request.request.body).toEqual({
      outcome: 'handed_over',
      reasonCode: 'driver_offline',
      reason: '',
      handedOverAt: '2026-11-28T08:30:00.000Z',
    });
    request.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();

    expect(closed.value).toBe(true);
  });

  it('une remise sans heure envoie « heure non connue » (null)', async () => {
    const { fixture, http } = open();
    chooseOutcome(fixture, 'handed_over');
    chooseReason(fixture, 'scan_missed');
    submitButton(fixture).click();

    const request = http.expectOne(URL);
    expect(request.request.body).toEqual({
      outcome: 'handed_over',
      reasonCode: 'scan_missed',
      reason: '',
      handedOverAt: null,
    });
    request.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
  });

  it('une autre issue n’envoie jamais d’heure, même saisie avant de changer d’issue', async () => {
    const { fixture, http } = open();
    chooseOutcome(fixture, 'handed_over');
    setMoment(fixture, '2026-11-28', '09:30');
    chooseOutcome(fixture, 'brought_back');
    chooseReason(fixture, 'other');
    setReason(fixture, '  Client absent  ');
    submitButton(fixture).click();

    const request = http.expectOne(URL);
    expect(request.request.body).toEqual({
      outcome: 'brought_back',
      reasonCode: 'other',
      reason: 'Client absent',
    });
    request.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
  });

  it('le refus du serveur s’affiche tel quel, et le réessai garde la même clé', async () => {
    const { fixture, http, closed } = open(stop({ orderState: 'handed_over' }));
    const refusal = 'Cet arrêt est déjà fermé : il n’y a rien à constater.';
    chooseReason(fixture, 'scan_missed');
    submitButton(fixture).click();

    const first = http.expectOne(URL);
    const key = first.request.headers.get('Idempotency-Key');
    expect(first.request.body).toEqual({
      outcome: 'already_handed_over',
      reasonCode: 'scan_missed',
      reason: '',
    });
    first.flush(
      { code: 'delivery.stop_already_resolved', message: refusal },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(closed.value).toBe('open');
    expect(
      fixture.debugElement.query(By.css('[data-adjustment-error]')).nativeElement.textContent,
    ).toContain(refusal);

    submitButton(fixture).click();
    const second = http.expectOne(URL);
    expect(second.request.headers.get('Idempotency-Key')).toBe(key);
    second.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
  });
});
