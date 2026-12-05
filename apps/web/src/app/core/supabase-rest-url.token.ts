import { InjectionToken } from '@angular/core';
import { environment } from '../../environments/environment';

export const SUPABASE_REST_URL = new InjectionToken<string>('SUPABASE_REST_URL', {
  providedIn: 'root',
  factory: () => `${environment.supabaseUrl.replace(/\/+$/, '')}/rest/v1`,
});
