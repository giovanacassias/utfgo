export type PasswordStrengthLevel = 'insufficient' | 'weak' | 'medium' | 'strong';

export interface PasswordStrengthEvaluation {
  level: PasswordStrengthLevel;
  label: string;
  isAcceptable: boolean;
  missingHints: string[];
}

const MINIMUM_PASSWORD_LENGTH = 8;

const STRONG_CRITERIA: ReadonlyArray<{
  test: (password: string) => boolean;
  hint: string;
}> = [
  {
    test: (password) => password.length > MINIMUM_PASSWORD_LENGTH,
    hint: 'Ter mais de 8 caracteres',
  },
  { test: (password) => /[A-Z]/.test(password), hint: 'Incluir letra maiúscula' },
  { test: (password) => /[a-z]/.test(password), hint: 'Incluir letra minúscula' },
  { test: (password) => /\d/.test(password), hint: 'Incluir número' },
  { test: (password) => /[^A-Za-z0-9]/.test(password), hint: 'Incluir símbolo' },
];

/**
 * Evaluates password strength against UTFgo account creation rules and lists
 * the remaining criteria needed to reach the strong tier.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthEvaluation {
  const length = password.length;

  if (length < MINIMUM_PASSWORD_LENGTH) {
    const remaining = MINIMUM_PASSWORD_LENGTH - length;
    const unit = remaining === 1 ? 'caractere' : 'caracteres';

    return {
      level: 'insufficient',
      label: 'Insuficiente',
      isAcceptable: false,
      missingHints: [`Adicione mais ${remaining} ${unit} para atingir o mínimo de 8.`],
    };
  }

  const missingHints = STRONG_CRITERIA.filter((criterion) => !criterion.test(password)).map(
    (criterion) => criterion.hint,
  );

  if (missingHints.length === 0) {
    return {
      level: 'strong',
      label: 'Forte',
      isAcceptable: true,
      missingHints: [],
    };
  }

  const hasLettersAndNumbers = /[A-Za-z]/.test(password) && /\d/.test(password);

  return {
    level: hasLettersAndNumbers ? 'medium' : 'weak',
    label: hasLettersAndNumbers ? 'Média' : 'Fraca',
    isAcceptable: true,
    missingHints,
  };
}
