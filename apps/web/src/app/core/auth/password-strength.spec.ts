import { describe, expect, it } from 'vitest';

import { evaluatePasswordStrength } from './password-strength';

describe('evaluatePasswordStrength', () => {
  it('classifies empty or < 8 character passwords as insufficient and unacceptable', () => {
    const empty = evaluatePasswordStrength('');
    expect(empty.level).toBe('insufficient');
    expect(empty.label).toBe('Insuficiente');
    expect(empty.isAcceptable).toBe(false);
    expect(empty.missingHints).toEqual(['Adicione mais 8 caracteres para atingir o mínimo de 8.']);

    const sevenChars = evaluatePasswordStrength('Abc123!');
    expect(sevenChars.level).toBe('insufficient');
    expect(sevenChars.label).toBe('Insuficiente');
    expect(sevenChars.isAcceptable).toBe(false);
    expect(sevenChars.missingHints).toEqual([
      'Adicione mais 1 caractere para atingir o mínimo de 8.',
    ]);

    const threeChars = evaluatePasswordStrength('abc');
    expect(threeChars.level).toBe('insufficient');
    expect(threeChars.isAcceptable).toBe(false);
    expect(threeChars.missingHints).toEqual([
      'Adicione mais 5 caracteres para atingir o mínimo de 8.',
    ]);
  });

  it('classifies >= 8 characters with a single character type as Fraca and acceptable', () => {
    const onlyLetters = evaluatePasswordStrength('abcdefgh');
    expect(onlyLetters.level).toBe('weak');
    expect(onlyLetters.label).toBe('Fraca');
    expect(onlyLetters.isAcceptable).toBe(true);
    expect(onlyLetters.missingHints).toEqual([
      'Ter mais de 8 caracteres',
      'Incluir letra maiúscula',
      'Incluir número',
      'Incluir símbolo',
    ]);

    const onlyDigits = evaluatePasswordStrength('123456789');
    expect(onlyDigits.level).toBe('weak');
    expect(onlyDigits.label).toBe('Fraca');
    expect(onlyDigits.isAcceptable).toBe(true);
    expect(onlyDigits.missingHints).toEqual([
      'Incluir letra maiúscula',
      'Incluir letra minúscula',
      'Incluir símbolo',
    ]);
  });

  it('classifies >= 8 characters combining letters and numbers without all strong criteria as Média and acceptable', () => {
    const lettersAndNumbers = evaluatePasswordStrength('abcd1234');
    expect(lettersAndNumbers.level).toBe('medium');
    expect(lettersAndNumbers.label).toBe('Média');
    expect(lettersAndNumbers.isAcceptable).toBe(true);
    expect(lettersAndNumbers.missingHints).toEqual([
      'Ter mais de 8 caracteres',
      'Incluir letra maiúscula',
      'Incluir símbolo',
    ]);

    const exactlyEightWithAllTypes = evaluatePasswordStrength('Abcd123!');
    expect(exactlyEightWithAllTypes.level).toBe('medium');
    expect(exactlyEightWithAllTypes.label).toBe('Média');
    expect(exactlyEightWithAllTypes.isAcceptable).toBe(true);
    expect(exactlyEightWithAllTypes.missingHints).toEqual(['Ter mais de 8 caracteres']);
  });

  it('classifies > 8 characters with uppercase, lowercase, number, and symbol as Forte with no pending hints', () => {
    const strong = evaluatePasswordStrength('Abcd1234!');
    expect(strong.level).toBe('strong');
    expect(strong.label).toBe('Forte');
    expect(strong.isAcceptable).toBe(true);
    expect(strong.missingHints).toEqual([]);
  });
});
