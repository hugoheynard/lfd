import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RegularAbsenteesView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { RegularAbsentees } from '../regular-absentees/regular-absentees';

@Component({
  imports: [RegularAbsentees],
  template: `<app-regular-absentees day="2030-01-15" />`,
})
class Host {}

const VIEW: RegularAbsenteesView = {
  date: '2030-01-15',
  minDaysPerWeek: 3,
  weeks: 4,
  regularCount: 2,
  absentees: [
    {
      companyId: 'co_1',
      reference: 'C-AAA111',
      name: 'Chalet Sharpei',
      orderedDays: 16,
      daysPerWeek: 4,
      lastServiceDay: '2030-01-14',
    },
  ],
};

describe('réguliers sans commande', () => {
  it('demande le jour et le seuil par défaut, puis liste les absents', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);

    const req = http.expectOne((r) => r.url.endsWith('/admin/daily-summary/regular-absentees'));
    expect(req.request.params.get('date')).toBe('2030-01-15');
    expect(req.request.params.get('minDaysPerWeek')).toBe('3');
    expect(req.request.params.get('weeks')).toBe('4');
    req.flush(VIEW);
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Chalet Sharpei');
    expect(text).toContain('1 compte(s) régulier(s) sur 2');
  });
});
