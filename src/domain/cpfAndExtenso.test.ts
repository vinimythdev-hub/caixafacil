import { describe, expect, it } from 'vitest';
import { formatCpfBR, isValidCpfDigits, maskCpfBR, stripCpfDigits } from '../../shared/cpf.mjs';
import { valorPorExtensoBRL } from '../../shared/valorExtenso.mjs';

describe('CPF helpers e validação', () => {
  it('valida CPFs corretos e rejeita sequências inválidas', () => {
    expect(isValidCpfDigits('52998224725')).toBe(true);
    expect(isValidCpfDigits('529.982.247-25')).toBe(true);
    expect(isValidCpfDigits('11111111111')).toBe(false);
    expect(isValidCpfDigits('52998224720')).toBe(false);
    expect(isValidCpfDigits('12345')).toBe(false);
  });

  it('formata e mascara CPF corretamente (LGPD)', () => {
    expect(stripCpfDigits('529.982.247-25')).toBe('52998224725');
    expect(formatCpfBR('52998224725')).toBe('529.982.247-25');
    expect(maskCpfBR('52998224725')).toBe('***.982.247-**');
  });
});

describe('Valor por extenso em BRL', () => {
  it('converte valores comuns em centavos para extenso jurídico', () => {
    expect(valorPorExtensoBRL(0)).toBe('zero real');
    expect(valorPorExtensoBRL(100)).toBe('um real');
    expect(valorPorExtensoBRL(150)).toBe('um real e cinquenta centavos');
    expect(valorPorExtensoBRL(200000)).toBe('dois mil reais');
    expect(valorPorExtensoBRL(100000000)).toBe('um milhão de reais');
  });
});
