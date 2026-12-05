import {
  arredondarMoeda,
  formatarMoeda,
  formatarValor,
  parsearDecimalSeguro,
  parsearInteiroSeguro,
} from '../utils/moeda';

describe('Utilitários de moeda e parsing seguro', () => {
  test('arredonda corretamente casos clássicos de ponto flutuante', () => {
    expect(arredondarMoeda(0.1 + 0.2)).toBe(0.3);
    expect(arredondarMoeda(19.999)).toBe(20);
    expect(arredondarMoeda(12.345)).toBe(12.35);
    expect(arredondarMoeda(-0)).toBe(0);
    expect(arredondarMoeda(Number.NaN)).toBe(0);
  });

  test('formata valores no padrão BRL', () => {
    expect(formatarValor(12)).toBe('12,00');
    expect(formatarMoeda(12.5)).toBe('R$ 12,50');
    expect(formatarMoeda(0.1 + 0.2)).toBe('R$ 0,30');
  });

  test('parsearDecimalSeguro aceita vírgula e ponto e rejeita lixo ou negativos', () => {
    expect(parsearDecimalSeguro('12,50')).toBe(12.5);
    expect(parsearDecimalSeguro(' 5.00 ')).toBe(5);
    expect(parsearDecimalSeguro('0')).toBe(0);
    expect(Number.isNaN(parsearDecimalSeguro('12abc'))).toBe(true);
    expect(Number.isNaN(parsearDecimalSeguro('-5,00'))).toBe(true);
    expect(Number.isNaN(parsearDecimalSeguro(''))).toBe(true);
  });

  test('parsearInteiroSeguro aceita apenas inteiros não negativos', () => {
    expect(parsearInteiroSeguro('48')).toBe(48);
    expect(parsearInteiroSeguro('0')).toBe(0);
    expect(Number.isNaN(parsearInteiroSeguro('3.5'))).toBe(true);
    expect(Number.isNaN(parsearInteiroSeguro('-1'))).toBe(true);
    expect(Number.isNaN(parsearInteiroSeguro('12un'))).toBe(true);
  });
});
