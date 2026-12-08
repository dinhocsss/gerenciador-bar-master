import { calcularDiasEmAtraso, formatarDataCurta } from '../utils/datas';

describe('Utilitários de datas e dias em atraso', () => {
  test('retorna 0 dias quando comanda foi aberta no mesmo dia local', () => {
    const abertura = new Date(2026, 11, 7, 10, 0, 0);
    const referencia = new Date(2026, 11, 7, 23, 59, 0);
    expect(calcularDiasEmAtraso(abertura, referencia)).toBe(0);
  });

  test('conta 1 dia em atraso assim que vira a meia-noite local', () => {
    const abertura = new Date(2026, 11, 6, 23, 50, 0);
    const referencia = new Date(2026, 11, 7, 0, 10, 0);
    expect(calcularDiasEmAtraso(abertura, referencia)).toBe(1);
  });

  test('conta múltiplos dias inclusive na virada de mês e ano', () => {
    const abertura = new Date(2026, 11, 30, 18, 0, 0);
    const referencia = new Date(2027, 0, 2, 9, 0, 0);
    expect(calcularDiasEmAtraso(abertura, referencia)).toBe(3);
  });

  test('nunca retorna dias negativos se relógio estiver adiantado na abertura', () => {
    const abertura = new Date(2026, 11, 8, 10, 0, 0);
    const referencia = new Date(2026, 11, 7, 10, 0, 0);
    expect(calcularDiasEmAtraso(abertura, referencia)).toBe(0);
  });

  test('formata data curta no padrão DD/MM', () => {
    expect(formatarDataCurta(new Date(2026, 0, 5, 14, 0, 0))).toBe('05/01');
    expect(formatarDataCurta(new Date(2026, 11, 25, 20, 0, 0))).toBe('25/12');
  });
});
