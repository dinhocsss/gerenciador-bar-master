import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardEvent, Platform, View } from 'react-native';

export interface CalculoSobreposicaoTecladoParams {
  modalY: number;
  modalHeight: number;
  keyboardScreenY?: number | null;
  keyboardHeight?: number | null;
  tecladoAberto: boolean;
}

/**
 * Calcula a sobreposição real (em px) entre a base do container do Modal e o topo do teclado.
 * - Se o Modal não foi redimensionado pelo Android: retorna `(modalY + modalHeight) - keyboardScreenY`.
 * - Se o Android já redimensionou o Modal: `(modalY + modalHeight) <= keyboardScreenY`, retornando `0`.
 * - Se `keyboardScreenY` não vier válido ou o container ainda não tiver altura medida: fallback para `keyboardHeight`.
 */
export function calcularSobreposicaoTecladoModal(
  params: CalculoSobreposicaoTecladoParams
): number {
  if (!params.tecladoAberto) {
    return 0;
  }

  const { modalY, modalHeight, keyboardScreenY, keyboardHeight } = params;

  const temMedidaModalValida =
    Number.isFinite(modalY) && Number.isFinite(modalHeight) && modalHeight > 0;
  const temScreenYValido =
    typeof keyboardScreenY === 'number' &&
    Number.isFinite(keyboardScreenY) &&
    keyboardScreenY > 0;

  if (temMedidaModalValida && temScreenYValido) {
    return Math.max(0, Math.round(modalY + modalHeight - keyboardScreenY));
  }

  if (typeof keyboardHeight === 'number' && Number.isFinite(keyboardHeight) && keyboardHeight > 0) {
    return Math.round(keyboardHeight);
  }

  return 0;
}

export interface ResultadoModalKeyboardOffset {
  containerRef: React.RefObject<React.ComponentRef<typeof View> | null>;
  keyboardOffset: number;
  tecladoAberto: boolean;
}

export function useModalKeyboardOffset(visivel: boolean): ResultadoModalKeyboardOffset {
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [tecladoAberto, setTecladoAberto] = useState(false);

  useEffect(() => {
    const eventoMostrar = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const eventoEsconder = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const subAbrir = Keyboard.addListener(eventoMostrar, (evento: KeyboardEvent) => {
      setTecladoAberto(true);
      const keyboardScreenY = evento.endCoordinates?.screenY;
      const keyboardHeight = evento.endCoordinates?.height;
      const node = containerRef.current;

      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((_x, y, _w, height) => {
          const overlap = calcularSobreposicaoTecladoModal({
            modalY: y,
            modalHeight: height,
            keyboardScreenY,
            keyboardHeight,
            tecladoAberto: true,
          });
          setKeyboardOffset(overlap);
        });
      } else {
        const overlap = calcularSobreposicaoTecladoModal({
          modalY: 0,
          modalHeight: 0,
          keyboardScreenY,
          keyboardHeight,
          tecladoAberto: true,
        });
        setKeyboardOffset(overlap);
      }
    });

    const subFechar = Keyboard.addListener(eventoEsconder, () => {
      setTecladoAberto(false);
      setKeyboardOffset(0);
    });

    return () => {
      subAbrir.remove();
      subFechar.remove();
    };
  }, []);

  return {
    containerRef,
    keyboardOffset: visivel ? keyboardOffset : 0,
    tecladoAberto: visivel && tecladoAberto,
  };
}
