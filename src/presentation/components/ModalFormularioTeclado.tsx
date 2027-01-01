import React from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { useModalKeyboardOffset } from '../hooks/useModalKeyboardOffset';

interface ModalFormularioTecladoProps {
  visivel: boolean;
  variante: 'centralizado' | 'inferior';
  cheio?: boolean;
  margemTopoFechado?: number;
  aoSolicitarFechar: () => void;
  children: React.ReactNode;
}

/**
 * Container padrão para TODOS os <Modal> com TextInput do app.
 * - Não usa KeyboardAvoidingView dentro do Modal (evita conflitos e duplo padding no Android).
 * - Mede a sobreposição real do teclado via `useModalKeyboardOffset` e aplica `paddingBottom`
 *   exclusivamente no backdrop escuro externo (fora do card branco).
 * - Mantém o card branco limitado a `maxHeight: '100%'` do espaço entre o topo seguro e o teclado.
 */
export const ModalFormularioTeclado: React.FC<ModalFormularioTecladoProps> = ({
  visivel,
  variante,
  cheio = true,
  margemTopoFechado = 20,
  aoSolicitarFechar,
  children,
}) => {
  const insets = useSafeAreaInsets();
  const { containerRef, keyboardOffset, tecladoAberto } = useModalKeyboardOffset(visivel);

  if (variante === 'centralizado') {
    return (
      <Modal
        visible={visivel}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={aoSolicitarFechar}
      >
        <View
          ref={containerRef}
          collapsable={false}
          style={[
            styles.backdropCentralizado,
            {
              paddingTop: insets.top + 12,
              paddingBottom: tecladoAberto
                ? keyboardOffset + 12
                : Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.caixaCentralizada}>
            <ScrollView
              style={styles.scrollCardCentralizado}
              contentContainerStyle={styles.scrollCardCentralizadoConteudo}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visivel}
      transparent={true}
      animationType="slide"
      statusBarTranslucent={true}
      onRequestClose={aoSolicitarFechar}
    >
      <View
        ref={containerRef}
        collapsable={false}
        style={[
          styles.backdropInferior,
          {
            paddingTop: insets.top + (tecladoAberto ? 12 : margemTopoFechado),
            paddingBottom: keyboardOffset,
          },
        ]}
      >
        <View
          style={[
            styles.containerInferior,
            cheio ? styles.containerInferiorCheio : styles.containerInferiorCompacto,
            {
              paddingBottom: tecladoAberto ? 12 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdropCentralizado: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  caixaCentralizada: {
    width: '100%',
    maxHeight: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 5,
    overflow: 'hidden',
  },
  scrollCardCentralizado: {
    flexGrow: 0,
  },
  scrollCardCentralizadoConteudo: {
    padding: 20,
  },
  backdropInferior: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  containerInferior: {
    width: '100%',
    maxHeight: '100%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  containerInferiorCheio: {
    flex: 1,
  },
  containerInferiorCompacto: {
    flexShrink: 1,
  },
});
