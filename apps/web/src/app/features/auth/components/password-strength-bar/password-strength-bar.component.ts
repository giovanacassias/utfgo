import { Component, computed, input } from '@angular/core';

import {
  PasswordStrengthLevel,
  evaluatePasswordStrength,
} from '../../../../core/auth/password-strength';

const LEVEL_SEGMENTS: Record<PasswordStrengthLevel, number> = {
  insufficient: 1,
  weak: 2,
  medium: 3,
  strong: 4,
};

const LEVEL_BAR_CLASS: Record<PasswordStrengthLevel, string> = {
  insufficient: 'bg-danger',
  weak: 'bg-primary',
  medium: 'bg-tertiary',
  strong: 'bg-success',
};

const LEVEL_BADGE_CLASS: Record<PasswordStrengthLevel, string> = {
  insufficient: 'bg-danger-surface text-danger',
  weak: 'bg-warning-surface text-text-primary',
  medium: 'bg-surface-muted text-tertiary',
  strong: 'bg-surface-muted text-text-primary',
};

const SEGMENT_INDICES = [0, 1, 2, 3] as const;

@Component({
  selector: 'app-password-strength-bar',
  template: `
    <div
      class="grid gap-2 rounded-control border border-border bg-surface-muted p-3"
      role="status"
      aria-live="polite"
      [attr.data-strength]="evaluation().level"
    >
      <div class="grid grid-cols-4 gap-2" aria-hidden="true">
        @for (index of segmentIndices; track index) {
          <span class="h-2 rounded-full transition-colors" [class]="segmentClass(index)"></span>
        }
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-caption font-semibold text-text-primary">
          Força da senha: {{ evaluation().label }}
        </span>
        <span class="rounded-full px-2 py-0.5 text-caption font-semibold" [class]="badgeClass()">
          {{ evaluation().isAcceptable ? 'Senha aceitável' : 'Não aceitável (mínimo de 8)' }}
        </span>
      </div>

      @if (evaluation().missingHints.length > 0) {
        <ul class="grid gap-1 text-caption text-text-secondary">
          @for (hint of evaluation().missingHints; track hint) {
            <li>• {{ hint }}</li>
          }
        </ul>
      } @else {
        <p class="text-caption font-medium text-text-primary">
          Senha forte — sem pendências para fortalecer.
        </p>
      }
    </div>
  `,
})
export class PasswordStrengthBarComponent {
  readonly password = input<string>('');

  protected readonly segmentIndices = SEGMENT_INDICES;
  protected readonly evaluation = computed(() => evaluatePasswordStrength(this.password()));
  protected readonly badgeClass = computed(() => LEVEL_BADGE_CLASS[this.evaluation().level]);

  protected segmentClass(index: number): string {
    const level = this.evaluation().level;
    return index < LEVEL_SEGMENTS[level] ? LEVEL_BAR_CLASS[level] : 'bg-control-disabled';
  }
}
