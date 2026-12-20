import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  RefreshControl,
  AppState,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ResumoPlacarPurrinha } from '../../domain/entities/RodadaPurrinha';
import { GerenciarPurrinhaUseCase } from '../../domain/usecases/GerenciarPurrinhaUseCase';
import { formatarMoeda } from '../../domain/utils/moeda';
import { MenuLateral, TelaApp } from '../components/MenuLateral';
import {
  obterCreditosEmCache,
  obterPlacarEmCache,
  obterProdutosEmCache,
  salvarPlacarEmCache,
} from '../state/cacheSessao';
import { colors } from '../../theme/colors';

interface TelaPurrinhaProps {
  gerenciarPurrinhaUC: GerenciarPurrinhaUseCase;
  aoNavegar: (destino: TelaApp) => void;
  aoSair: () => Promise<void>;
}

export const TelaPurrinha: React.FC<TelaPurrinhaProps> = ({
  gerenciarPurrinhaUC,
  aoNavegar,
  aoSair,
}) => {
  const [placar, setPlacar] = useState<ResumoPlacarPurrinha[]>(() => obterPlacarEmCache() ?? []);
  const [carregandoInicial, setCarregandoInicial] = useState(
    () => obterPlacarEmCache() === null
  );
  const [processando, setProcessando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [menuVisivel, setMenuVisivel] = useState(false);

  const carregarPlacar = useCallback(async () => {
    try {
      const lista = await gerenciarPurrinhaUC.listarPlacar();
      salvarPlacarEmCache(lista);
      setPlacar(lista);
      setCarregandoInicial(false);
    } catch (erro: unknown) {
      setCarregandoInicial(false);
      const msg =
        erro instanceof Error ? erro.message : 'Não foi possível carregar o placar da Purrinha.';
      Alert.alert('Erro', msg);
    }
  }, [gerenciarPurrinhaUC]);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      try {
        const lista = await gerenciarPurrinhaUC.listarPlacar();
        if (ativo) {
          salvarPlacarEmCache(lista);
          setPlacar(lista);
        }
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Não foi possível carregar o placar da Purrinha.';
        if (ativo) {
          Alert.alert('Erro', msg);
        }
      } finally {
        if (ativo) {
          setCarregandoInicial(false);
        }
      }
    };
    void carregar();

    const appStateSubscription = AppState.addEventListener('change', (estado) => {
      if (estado === 'active' && ativo) {
        void carregar();
      }
    });

    return () => {
      ativo = false;
      appStateSubscription.remove();
    };
  }, [gerenciarPurrinhaUC]);

  const handleAtualizar = async () => {
    if (atualizando) return;
    setAtualizando(true);
    try {
      await carregarPlacar();
    } finally {
      setAtualizando(false);
    }
  };

  const handleRemoverDoPlacar = (item: ResumoPlacarPurrinha) => {
    if (processando) return;

    if (!item.podeRemoverDoPlacar) {
      Alert.alert(
        'Comanda Aberta',
        `"${item.clienteNome}" ainda está com a comanda aberta no bar. Feche a conta dele primeiro ou estorne a rodada dentro da comanda.`
      );
      return;
    }

    Alert.alert(
      'Remover do Placar',
      `Tirar "${item.clienteNome}" do placar da Purrinha?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            setProcessando(true);
            try {
              await gerenciarPurrinhaUC.removerJogadorDoPlacar(item.chaveCliente);
              await carregarPlacar();
            } catch (erro: unknown) {
              const msg =
                erro instanceof Error ? erro.message : 'Não foi possível remover do placar.';
              Alert.alert('Atenção', msg);
            } finally {
              setProcessando(false);
            }
          },
        },
      ]
    );
  };

  const handleLimparContasFechadas = () => {
    if (processando) return;

    Alert.alert(
      'Limpar Placar',
      'Remover do placar todos os jogadores que já fecharam a conta? (Jogadores com comanda aberta continuarão no placar.)',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar Fechadas',
          style: 'destructive',
          onPress: async () => {
            setProcessando(true);
            try {
              await gerenciarPurrinhaUC.limparPlacarContasFechadas();
              await carregarPlacar();
            } catch (erro: unknown) {
              const msg =
                erro instanceof Error ? erro.message : 'Não foi possível limpar o placar.';
              Alert.alert('Erro', msg);
            } finally {
              setProcessando(false);
            }
          },
        },
      ]
    );
  };

  const totalCombosMesa = placar.reduce((acc, c) => acc + c.totalDerrotas, 0);
  const valorTotalMesa = placar.reduce((acc, c) => acc + c.valorTotalPurrinha, 0);
  const temAlgumaContaFechada = placar.some((c) => c.podeRemoverDoPlacar);

  const handleConfirmarLogout = () => {
    if (processando) return;
    Alert.alert('Sair da Conta', 'Deseja encerrar sua sessão neste aparelho?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: async () => {
          setProcessando(true);
          try {
            await aoSair();
          } catch (erro: unknown) {
            const msg = erro instanceof Error ? erro.message : 'Falha ao encerrar sessão.';
            Alert.alert('Erro', msg);
          } finally {
            setProcessando(false);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.barraSuperior}>
        <View style={styles.grupoEsquerdaTopo}>
          <TouchableOpacity
            style={styles.botaoIconeTopo}
            disabled={processando}
            onPress={() => setMenuVisivel(true)}
            accessibilityLabel="Abrir menu"
            hitSlop={6}
          >
            <MaterialCommunityIcons name="menu" size={26} color={colors.onPrimary} />
          </TouchableOpacity>
          <Text style={styles.tituloTela}>Purrinha</Text>
        </View>

        <View style={styles.botoesTopo}>
          {temAlgumaContaFechada && (
            <TouchableOpacity
              style={styles.botaoLimpar}
              disabled={processando}
              onPress={handleLimparContasFechadas}
              accessibilityLabel="Limpar contas fechadas do placar"
            >
              <Text style={styles.textoBotaoLimpar}>LIMPAR</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.botaoIconeTopo}
            disabled={processando}
            onPress={() => aoNavegar('PRINCIPAL')}
            accessibilityLabel="Voltar para Comandas"
            hitSlop={4}
          >
            <MaterialCommunityIcons
              name="receipt-text-outline"
              size={24}
              color={colors.onPrimary}
            />
          </TouchableOpacity>
        </View>
      </View>

      <MenuLateral
        visivel={menuVisivel}
        telaAtual="PURRINHA"
        desabilitado={processando}
        qtdItensReposicao={
          (obterProdutosEmCache() ?? []).filter((p) => p.precisaReposicao()).length
        }
        qtdClientesComCredito={
          (obterCreditosEmCache() ?? []).filter((r) => r.temSaldoAtivo).length
        }
        aoFechar={() => setMenuVisivel(false)}
        aoNavegar={aoNavegar}
        aoSair={handleConfirmarLogout}
      />

      {placar.length > 0 && (
        <View style={styles.painelResumo}>
          <View style={styles.itemResumo}>
            <Text style={styles.labelResumo}>Total de Derrotas</Text>
            <Text style={styles.valorResumo}>
              {totalCombosMesa} {totalCombosMesa === 1 ? 'combo' : 'combos'}
            </Text>
          </View>
          <View style={styles.divisorVertical} />
          <View style={styles.itemResumo}>
            <Text style={styles.labelResumo}>Total em Combos</Text>
            <Text style={styles.valorResumoVerde}>{formatarMoeda(valorTotalMesa)}</Text>
          </View>
        </View>
      )}

      {carregandoInicial && placar.length === 0 ? (
        <View style={styles.estadoCarregando}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.textoCarregando}>Carregando placar...</Text>
        </View>
      ) : placar.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.estadoVazio}
          refreshControl={
            <RefreshControl
              refreshing={atualizando}
              onRefresh={() => {
                void handleAtualizar();
              }}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          <Text style={styles.iconeVazio}>🎲</Text>
          <Text style={styles.tituloVazio}>Ninguém perdeu na Purrinha ainda</Text>
          <Text style={styles.subtituloVazio}>
            Quando você tocar no botão &quot;🎲 Purrinha&quot; no card de algum cliente, o placar de derrotas aparecerá aqui e o valor será somado à conta do cliente.
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          data={placar}
          keyExtractor={(item) => item.chaveCliente}
          contentContainerStyle={styles.lista}
          refreshControl={
            <RefreshControl
              refreshing={atualizando}
              onRefresh={() => {
                void handleAtualizar();
              }}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item, index }) => {
            const statusTexto = item.contaAtiva ? 'CONTA ABERTA' : 'CONTA FECHADA';

            return (
              <View style={styles.cardPerdedor}>
                <View style={styles.linhaTopoCard}>
                  <View style={styles.posicaoBadge}>
                    <Text style={styles.textoPosicao}>{index + 1}º</Text>
                  </View>

                  <View style={styles.infoCentral}>
                    <View style={styles.linhaNomeStatus}>
                      <Text style={styles.textoLinhaPrincipal} numberOfLines={1}>
                        {item.clienteNome}
                      </Text>
                      <View
                        style={[
                          styles.badgeStatus,
                          item.contaAtiva ? styles.badgeAberta : styles.badgeFechada,
                        ]}
                      >
                        <Text
                          style={[
                            styles.textoBadgeStatus,
                            item.contaAtiva
                              ? styles.textoBadgeAberta
                              : styles.textoBadgeFechada,
                          ]}
                        >
                          {statusTexto}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.subtextoDetalhe}>
                      Perdeu {item.totalDerrotas}{' '}
                      {item.totalDerrotas === 1 ? 'combo' : 'combos'} • Purrinha:{' '}
                      {formatarMoeda(item.valorTotalPurrinha)}
                    </Text>

                    {item.contaAtiva && item.totalContaBar !== null && (
                      <Text style={styles.subtextoContaBar}>
                        Saldo atual na conta: {formatarMoeda(item.totalContaBar)}
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.botaoRemoverCard,
                      !item.podeRemoverDoPlacar && styles.botaoRemoverCardDesabilitado,
                    ]}
                    disabled={processando}
                    onPress={() => handleRemoverDoPlacar(item)}
                    accessibilityLabel={`Remover ${item.clienteNome} do placar`}
                  >
                    <Text style={styles.textoBotaoRemoverCard}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  barraSuperior: {
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    elevation: 3,
  },
  grupoEsquerdaTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  botoesTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  botaoIconeTopo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tituloTela: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.onPrimary,
    letterSpacing: 0.2,
  },
  botaoLimpar: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  textoBotaoLimpar: {
    fontWeight: 'bold',
    color: colors.danger,
    fontSize: 11,
  },
  painelResumo: {
    backgroundColor: colors.primarySoft,
    margin: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  itemResumo: {
    alignItems: 'center',
    flex: 1,
  },
  divisorVertical: {
    width: 1,
    height: '80%',
    backgroundColor: colors.primary,
  },
  labelResumo: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  valorResumo: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.onPrimary,
    marginTop: 2,
  },
  valorResumoVerde: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.onPrimary,
    marginTop: 2,
  },
  lista: {
    padding: 12,
  },
  cardPerdedor: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 1,
  },
  linhaTopoCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  posicaoBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textoPosicao: {
    fontWeight: 'bold',
    color: colors.onPrimary,
    fontSize: 13,
  },
  infoCentral: {
    flex: 1,
    marginRight: 8,
  },
  linhaNomeStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  textoLinhaPrincipal: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textTransform: 'uppercase',
  },
  badgeStatus: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  badgeAberta: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warningBorder,
  },
  badgeFechada: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
  textoBadgeStatus: {
    fontSize: 9,
    fontWeight: 'bold',
  },
  textoBadgeAberta: {
    color: colors.warning,
  },
  textoBadgeFechada: {
    color: colors.textSecondary,
  },
  subtextoDetalhe: {
    fontSize: 13,
    color: colors.textPrimary,
    marginTop: 4,
  },
  subtextoContaBar: {
    fontSize: 12,
    color: colors.success,
    fontWeight: '600',
    marginTop: 2,
  },
  botaoRemoverCard: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoRemoverCardDesabilitado: {
    opacity: 0.4,
  },
  textoBotaoRemoverCard: {
    color: colors.textSecondary,
    fontWeight: 'bold',
    fontSize: 13,
  },
  estadoCarregando: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  textoCarregando: {
    marginTop: 12,
    fontSize: 15,
    color: colors.textSecondary,
  },
  estadoVazio: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  iconeVazio: {
    fontSize: 48,
    marginBottom: 12,
  },
  tituloVazio: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtituloVazio: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});
