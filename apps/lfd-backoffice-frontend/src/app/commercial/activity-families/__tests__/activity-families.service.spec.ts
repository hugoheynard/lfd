import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../../api/api-config';
import { ActivityFamiliesService } from '../activity-families.service';

const URL = `${B2B_API_BASE}/admin/activity-families`;
const VIEW = { families: [{ id: 'f1', label: 'Restauration', prefixes: ['561'] }] };

describe('ActivityFamiliesService', () => {
  let service: ActivityFamiliesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ActivityFamiliesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lit la liste', async () => {
    const answer = service.list();
    http.expectOne({ method: 'GET', url: URL }).flush(VIEW);
    expect(await answer).toEqual(VIEW);
  });

  it('remplace la liste entière et rend la liste relue', async () => {
    const payload = { families: [{ label: 'Hôtellerie', prefixes: ['551'] }] };
    const answer = service.replace(payload);
    const request = http.expectOne({ method: 'PUT', url: URL });
    expect(request.request.body).toEqual(payload);
    request.flush(VIEW);
    expect(await answer).toEqual(VIEW);
  });
});
