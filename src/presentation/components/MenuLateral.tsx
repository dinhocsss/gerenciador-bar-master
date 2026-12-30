import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { LogoAmarelo } from './LogoAmarelo';
import { SeloAmbienteDev } from './SeloAmbienteDev';

export type TelaApp = 'PRINCIPAL' | 'CARDAPIO' | 'PURRINHA' | 'CREDITOS';

interface MenuLateralProps {
  visivel: boolean;
  telaAtual: TelaApp;
  desabilitado?: boolean;
  qtdItensReposicao?: number;
  qtdClientesComCredito?: number;
  aoFechar: () => void;
  aoNavegar: (destino: TelaApp) => void;
  aoSair: () => void;
}

interface ItemMenuConfig {
  destino: TelaApp;
  titulo: string;
  subtitulo: string;
  icone: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
}

const ITENS_MENU: ItemMenuConfig[] = [
  {
    destino: 'PRINCIPAL',
    titulo: 'Comandas',
    subtitulo: 'Tela principal e clientes ativos',
    icone: 'receipt-text-outline',
  },
  {
    destino: 'CARDAPIO',
    titulo: 'Cardápio e Estoque',
    subtitulo: 'Produtos, preços e promoções',
    icone: 'clipboard-list-outline',
  },
  {
    destino: 'PURRINHA',
    titulo: 'Placar da Purrinha',
    subtitulo: 'Ranking de derrotas da roda',
    icone: 'dice-multiple-outline',
  },
  {
    destino: 'CREDITOS',
    titulo: 'Créditos',
    subtitulo: 'Dinheiro e itens guardados',
    icone: 'wallet-outline',
  },
];

export const MenuLateral: React.FC<MenuLateralProps> = ({
  visivel,
  telaAtual,
  desabilitado = false,
  qtdItensReposicao = 0,
  qtdClientesComCredito = 0,
  aoFechar,
  aoNavegar,
  aoSair,
}) => {
  return (
    <Modal
      visible={visivel}
      transparent={true}
      animationType="fade"
      statusBarTranslucent={true}
      onRequestClose={aoFechar}
    >
      <View style={styles.containerOverlay}>
        <SafeAreaView style={styles.painel} edges={['top', 'bottom', 'left']}>
          <View style={styles.cabecalhoLogo}>
            <TouchableOpacity
              style={styles.botaoFechar}
              onPress={aoFechar}
              accessibilityLabel="Fechar menu"
              hitSlop={8}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.onPrimary} />
            </TouchableOpacity>
            <LogoAmarelo tamanho={132} />
            <SeloAmbienteDev variante="selo" style={styles.containerSeloDev} />
          </View>

          <View style={styles.listaOpcoes}>
            {ITENS_MENU.map((item) => {
              const ativo = telaAtual === item.destino;
              return (
                <TouchableOpacity
                  key={item.destino}
                  style={[styles.itemMenu, ativo && styles.itemMenuAtivo]}
                  disabled={desabilitado}
                  activeOpacity={0.75}
                  onPress={() => {
                    aoFechar();
                    if (!ativo) {
                      aoNavegar(item.destino);
                    }
                  }}
                >
                  <View style={[styles.iconeBox, ativo && styles.iconeBoxAtivo]}>
                    <MaterialCommunityIcons
                      name={item.icone}
                      size={22}
                      color={ativo ? colors.onPrimary : colors.textSecondary}
                    />
                  </View>
                  <View style={styles.textosItem}>
                    <View style={styles.linhaTituloItem}>
                      <Text style={[styles.tituloItem, ativo && styles.tituloItemAtivo]}>
                        {item.titulo}
                      </Text>
                      {item.destino === 'CARDAPIO' && qtdItensReposicao > 0 && (
                        <View style={styles.badgeReposicaoMenu}>
                          <Text style={styles.textoBadgeReposicaoMenu}>
                            {qtdItensReposicao} repor
                          </Text>
                        </View>
                      )}
                      {item.destino === 'CREDITOS' && qtdClientesComCredito > 0 && (
                        <View style={styles.badgeCreditoMenu}>
                          <Text style={styles.textoBadgeCreditoMenu}>
                            {qtdClientesComCredito}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.subtituloItem}>{item.subtitulo}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.rodape}>
            <TouchableOpacity
              style={styles.botaoSair}
              disabled={desabilitado}
              activeOpacity={0.75}
              onPress={() => {
                aoFechar();
                aoSair();
              }}
            >
              <MaterialCommunityIcons name="logout" size={20} color={colors.danger} />
              <Text style={styles.textoBotaoSair}>Sair da conta</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        <Pressable
          style={styles.areaFora}
          onPress={aoFechar}
          accessibilityLabel="Fechar menu lateral"
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  containerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.overlay,
  },
  painel: {
    width: '78%',
    maxWidth: 310,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    elevation: 10,
    shadowColor: colors.textPrimary,
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
  },
  areaFora: {
    flex: 1,
  },
  cabecalhoLogo: {
    backgroundColor: colors.primarySoft,
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    alignItems: 'center',
    position: 'relative',
  },
  containerSeloDev: {
    marginTop: 6,
  },
  botaoFechar: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listaOpcoes: {
    padding: 12,
    gap: 8,
    flex: 1,
  },
  itemMenu: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  itemMenuAtivo: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  iconeBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  iconeBoxAtivo: {
    backgroundColor: colors.primary,
  },
  textosItem: {
    flex: 1,
  },
  linhaTituloItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  badgeReposicaoMenu: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  textoBadgeReposicaoMenu: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.warning,
  },
  badgeCreditoMenu: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  textoBadgeCreditoMenu: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.success,
  },
  tituloItem: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  tituloItemAtivo: {
    color: colors.onPrimary,
  },
  subtituloItem: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  rodape: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  botaoSair: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 10,
    paddingVertical: 12,
  },
  textoBotaoSair: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.danger,
  },
});
