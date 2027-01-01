import { calcularSobreposicaoTecladoModal } from '../hooks/useModalKeyboardOffset';

describe('useModalKeyboardOffset — calcularSobreposicaoTecladoModal', () => {
  test('calcula a sobreposição exata quando o Modal não redimensiona no Android', () => {
    const overlap = calcularSobreposicaoTecladoModal({
      modalY: 0,
      modalHeight: 840,
      keyboardScreenY: 520,
      keyboardHeight: 320,
      tecladoAberto: true,
    });

    expect(overlap).toBe(320);
  });

  test('retorna 0 quando o Android já redimensionou o Modal acima do teclado (zero duplo ajuste)', () => {
    const overlap = calcularSobreposicaoTecladoModal({
      modalY: 0,
      modalHeight: 520,
      keyboardScreenY: 520,
      keyboardHeight: 320,
      tecladoAberto: true,
    });

    expect(overlap).toBe(0);
  });

  test('considera deslocamento vertical modalY ao calcular (y + height) - screenY', () => {
    const overlap = calcularSobreposicaoTecladoModal({
      modalY: 32,
      modalHeight: 808,
      keyboardScreenY: 540,
      keyboardHeight: 300,
      tecladoAberto: true,
    });

    expect(overlap).toBe(300);
  });

  test('usa fallback seguro para keyboardHeight quando screenY é inválido ou modalHeight é 0', () => {
    expect(
      calcularSobreposicaoTecladoModal({
        modalY: 0,
        modalHeight: 840,
        keyboardScreenY: 0,
        keyboardHeight: 315.4,
        tecladoAberto: true,
      })
    ).toBe(315);

    expect(
      calcularSobreposicaoTecladoModal({
        modalY: 0,
        modalHeight: 0,
        keyboardScreenY: 520,
        keyboardHeight: 320,
        tecladoAberto: true,
      })
    ).toBe(320);
  });

  test('retorna 0 imediatamente quando o teclado está fechado', () => {
    const overlap = calcularSobreposicaoTecladoModal({
      modalY: 0,
      modalHeight: 840,
      keyboardScreenY: 520,
      keyboardHeight: 320,
      tecladoAberto: false,
    });

    expect(overlap).toBe(0);
  });
});
