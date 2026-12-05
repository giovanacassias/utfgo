import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SUPABASE_REST_URL } from '../../../core/supabase-rest-url.token';
import { environment } from '../../../../environments/environment';
import { MeetingPointsService } from './meeting-points.service';

describe('MeetingPointsService Supabase integration', () => {
  let service: MeetingPointsService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SUPABASE_REST_URL, useValue: `${environment.supabaseUrl}/rest/v1` },
      ],
    });

    service = TestBed.inject(MeetingPointsService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('loads meeting points from the Supabase REST endpoint', async () => {
    const loading = service.loadPoints();
    const request = httpTesting.expectOne(
      `${environment.supabaseUrl}/rest/v1/meeting_points?select=*`,
    );

    expect(request.request.method).toBe('GET');
    request.flush([]);
    await loading;
  });
});
