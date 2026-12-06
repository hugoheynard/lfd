import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FlowRateWeekView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { flowRateCurveOption } from '../../flow-rate-chart';
import { FlowRateCurve } from './flow-rate-curve';

/**
 * 🔴 Une semaine sans commande servie, ou d'avant la mesure, est un TROU dans
 * la courbe, jamais un zéro — et la liste lue à l'écran le dit en mots.
 *
 * Les lundis sont des données comparées entre elles, jamais à l'horloge.
 */
const NO_COUNTS = { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null } as const;

const CURVE: readonly FlowRateWeekView[] = [
  { weekStart: '2026-11-02', measured: false, ...NO_COUNTS },
  { weekStart: '2026-11-09', measured: true, ...NO_COUNTS },
  {
    weekStart: '2026-11-16',
    measured: true,
    served: 40,
    adjusted: 2,
    suffering: 1,
    passed: 37,
    rate: 93,
  },
];

describe('FlowRateCurve', () => {
  it('trace un trou, pas un zéro, pour une semaine sans taux', () => {
    const option = flowRateCurveOption(CURVE);
    const series = Array.isArray(option.series) ? option.series[0] : option.series;

    expect(series?.data).toEqual([null, null, 93]);
    expect(series).toMatchObject({ connectNulls: false });
  });

  it('dit chaque semaine en mots, trous compris', async () => {
    TestBed.configureTestingModule({ imports: [FlowRateCurve] });
    // ECharts peint sur un canevas que jsdom n'a pas : seule la liste est éprouvée.
    TestBed.overrideComponent(FlowRateCurve, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(FlowRateCurve);
    fixture.componentRef.setInput('curve', CURVE);
    await fixture.whenStable();
    fixture.detectChanges();

    const items = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-flow-rate-weeks] li'),
    ].map((item) => item.textContent?.trim());
    expect(items).toEqual([
      'Semaine du 2 novembre 2026 : non mesurée.',
      'Semaine du 9 novembre 2026 : aucune commande servie.',
      'Semaine du 16 novembre 2026 : 93 % passées par le flux (40 commandes servies · 2 rattrapées · 1 en souffrance · 37 passées).',
    ]);
  });
});
