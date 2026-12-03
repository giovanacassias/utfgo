import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { PasswordStrengthBarComponent } from './password-strength-bar.component';

@Component({
  imports: [PasswordStrengthBarComponent],
  template: `<app-password-strength-bar [password]="password()" />`,
})
class TestHostComponent {
  readonly password = signal('');
}

describe('PasswordStrengthBarComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let root: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TestHostComponent],
    });
    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function setPassword(value: string): void {
    host.password.set(value);
    fixture.detectChanges();
  }

  it('classifies empty or < 8 character passwords as Insuficiente (not acceptable) and shows remaining characters', () => {
    const bar = root.querySelector('app-password-strength-bar');
    expect(bar).not.toBeNull();
    expect(bar?.textContent).toContain('Insuficiente');
    expect(bar?.textContent).toMatch(/não aceitável|mínimo de 8/i);
    expect(bar?.textContent).toContain('Adicione mais 8 caracteres para atingir o mínimo de 8.');

    setPassword('Ab1!');
    expect(bar?.textContent).toContain('Insuficiente');
    expect(bar?.textContent).toContain('Adicione mais 4 caracteres para atingir o mínimo de 8.');
    expect(bar?.querySelector('[data-strength="insufficient"]')).not.toBeNull();
  });

  it('classifies >= 8 characters with one character type as Fraca (acceptable) and lists hints to strengthen', () => {
    setPassword('abcdefgh');

    const bar = root.querySelector('app-password-strength-bar');
    expect(bar?.textContent).toContain('Fraca');
    expect(bar?.textContent).toMatch(/aceitável/i);
    expect(bar?.textContent).toContain('Ter mais de 8 caracteres');
    expect(bar?.textContent).toContain('Incluir letra maiúscula');
    expect(bar?.textContent).toContain('Incluir número');
    expect(bar?.textContent).toContain('Incluir símbolo');
    expect(bar?.querySelector('[data-strength="weak"]')).not.toBeNull();
  });

  it('classifies >= 8 characters with letters and numbers as Média (acceptable) and lists remaining strong criteria', () => {
    setPassword('abcd1234');

    const bar = root.querySelector('app-password-strength-bar');
    expect(bar?.textContent).toContain('Média');
    expect(bar?.textContent).toMatch(/aceitável/i);
    expect(bar?.textContent).toContain('Ter mais de 8 caracteres');
    expect(bar?.textContent).toContain('Incluir letra maiúscula');
    expect(bar?.textContent).toContain('Incluir símbolo');
    expect(bar?.querySelector('[data-strength="medium"]')).not.toBeNull();
  });

  it('classifies > 8 characters with uppercase, lowercase, number, and symbol as Forte with no pending items', () => {
    setPassword('Abcd1234!');

    const bar = root.querySelector('app-password-strength-bar');
    expect(bar?.textContent).toContain('Forte');
    expect(bar?.textContent).toMatch(/aceitável/i);
    expect(bar?.textContent).toMatch(/sem pendências/i);
    expect(bar?.querySelectorAll('li').length).toBe(0);
    expect(bar?.querySelector('[data-strength="strong"]')).not.toBeNull();
  });

  it('exposes a live status region for screen reader updates', () => {
    const status = root.querySelector('[role="status"]');
    expect(status).not.toBeNull();
    expect(status?.getAttribute('aria-live')).toBe('polite');
  });
});
