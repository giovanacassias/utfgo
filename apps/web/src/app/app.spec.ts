import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Hello, web');
  });

  it('announces loss of connectivity and clears the message when the connection returns', async () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    try {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const app: HTMLElement = fixture.nativeElement;
      const status = app.querySelector('[role="status"]');
      expect(status?.textContent?.trim()).toBe('');

      online.mockReturnValue(false);
      window.dispatchEvent(new Event('offline'));
      await fixture.whenStable();
      expect(status?.textContent).toContain('Sem internet');

      online.mockReturnValue(true);
      window.dispatchEvent(new Event('online'));
      await fixture.whenStable();
      expect(status?.textContent?.trim()).toBe('');
    } finally {
      online.mockRestore();
    }
  });

  it('shows the warning on first render when the app opens offline', async () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      const fixture = TestBed.createComponent(App);
      await fixture.whenStable();
      const app: HTMLElement = fixture.nativeElement;
      expect(app.querySelector('[role="status"]')?.textContent).toContain('Sem internet');
    } finally {
      online.mockRestore();
    }
  });
});
