import { InjectionToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as supabaseJs from '@supabase/supabase-js';
import { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../environments/environment';

import { SUPABASE_CLIENT } from './supabase-client.token';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: {} }) as unknown as SupabaseClient),
}));

describe('SUPABASE_CLIENT', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('is defined as an InjectionToken', () => {
    expect(SUPABASE_CLIENT).toBeInstanceOf(InjectionToken);
  });

  it('creates a SupabaseClient using environment settings without hitting the network in tests', () => {
    const client = TestBed.inject(SUPABASE_CLIENT);

    expect(supabaseJs.createClient).toHaveBeenCalledTimes(1);
    expect(supabaseJs.createClient).toHaveBeenCalledWith(
      environment.supabaseUrl,
      environment.supabasePublishableKey,
    );
    expect(client).toBeDefined();
  });

  it('allows overriding SUPABASE_CLIENT with a mock client in tests', () => {
    const mockClient = { auth: { getSession: vi.fn() } } as unknown as SupabaseClient;

    TestBed.configureTestingModule({
      providers: [{ provide: SUPABASE_CLIENT, useValue: mockClient }],
    });

    const injected = TestBed.inject(SUPABASE_CLIENT);

    expect(injected).toBe(mockClient);
    expect(supabaseJs.createClient).not.toHaveBeenCalled();
  });
});
