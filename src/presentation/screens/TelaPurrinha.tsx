import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { ResumoPlacarPurrinha } from '../../domain/entities/RodadaPurrinha';
import { GerenciarPurrinhaUseCase } from '../../domain/usecases/GerenciarPurrinhaUseCase';
import { formatarMoeda } from '../../domain/utils/moeda';

interface TelaPurrinhaProps {
  gerenciarPurrinhaUC: GerenciarPurrinhaUseCase;
  aoVoltar: () => void;
}

export const TelaPurrinha: React.FC<TelaPurrinhaProps> = ({
  gerenciarPurrinhaUC,
  aoVoltar,
}) => {
  const [placar, setPlacar] = useState<ResumoPlacarPurrinha[]>([]);
  const [processando, setProcessando] = useState(false);

  const carregarPlacar = useCallback(async () => {
    try {
      const lista = await gerenciarPurrinhaUC.listarPlacar();
      setPlacar(lista);
    } catch (erro: unknown) {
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
          setPlacar(lista);
        }
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Não foi possível carregar o placar da Purrinha.';
        if (ativo) {
          Alert.alert('Erro', msg);
        }
      }
    };
    void carregar();
    return () => {
      ativo = false;
    };
  }, [gerenciarPurrinhaUC]);

  const handlePagarSomentePurrinha = (item: ResumoPlacarPurrinha) => {
    if (processando || !item.pedidoIdAtivo || item.valorPendentePurrinha <= 0) return;

    Alert.alert(
      'Pagar Somente a Purrinha',
      `Confirmar recebimento de ${formatarMoeda(item.valorPendentePurrinha)} de "${item.clienteNome}"?\n\nA comanda do bar continuará aberta e ele poderá continuar jogando normalmente.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: `Confirmar (${formatarMoeda(item.valorPendentePurrinha)})`,
          onPress: async () => {
            setProcessando(true);
            try {
              await gerenciarPurrinhaUC.pagarSomentePurrinha(item.pedidoIdAtivo!);
              await carregarPlacar();
            } catch (erro: unknown) {
              const msg =
                erro instanceof Error ? erro.message : 'Falha ao quitar a Purrinha.';
              Alert.alert('Erro', msg);
            } finally {
              setProcessando(false);
            }
          },
        },
      ]
    );
  };

  const handleRemoverDoPlacar = (item: ResumoPlacarPurrinha) => {
    if (processando) return;

    if (item.valorPendentePurrinha > 0) {
      Alert.alert(
        'Purrinha em Aberto',
        `"${item.clienteNome}" ainda tem ${formatarMoeda(item.valorPendentePurrinha)} de Purrinha em aberto na comanda. Quite a Purrinha primeiro ou estorne o lançamento na comanda do cliente.`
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

  const handleLimparQuitados = () => {
    if (processando) return;

    Alert.alert(
      'Limpar Placar',
      'Remover do placar todos os registros de Purrinha já pagos? (Pendências em aberto em comandas ativas serão mantidas.)',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar Quitados',
          style: 'destructive',
          onPress: async () => {
            setProcessando(true);
            try {
              await gerenciarPurrinhaUC.limparPlacarQuitados();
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
  const valorPendenteMesa = placar.reduce((acc, c) => acc + c.valorPendentePurrinha, 0);
  const valorTotalMesa = placar.reduce((acc, c) => acc + c.valorTotalPurrinha, 0);
  const temAlgumQuitado = placar.some((c) => c.derrotasPagas > 0);

  return (
    <View style={styles.container}>
      <View style={styles.barraSuperior}>
        <TouchableOpacity style={styles.botaoVoltar} onPress={aoVoltar}>
          <Text style={styles.textoBotaoVoltar}>← VOLTAR</Text>
        </TouchableOpacity>
        <Text style={styles.tituloTela}>🎲 PLACAR DA PURRINHA</Text>
        {temAlgumQuitado ? (
          <TouchableOpacity
            style={styles.botaoLimpar}
            disabled={processando}
            onPress={handleLimparQuitados}
          >
            <Text style={styles.textoBotaoLimpar}>LIMPAR</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      {placar.length > 0 && (
        <View style={styles.painelResumo}>
          <View style={styles.itemResumo}>
            <Text style={styles.labelResumo}>Derrotas</Text>
            <Text style={styles.valorResumo}>{totalCombosMesa}</Text>
          </View>
          <View style={styles.divisorVertical} />
          <View style={styles.itemResumo}>
            <Text style={styles.labelResumo}>Em Aberto</Text>
            <Text
              style={[
                styles.valorResumo,
                valorPendenteMesa > 0 ? styles.textoPendente : styles.valorResumoVerde,
              ]}
            >
              {formatarMoeda(valorPendenteMesa)}
            </Text>
          </View>
          <View style={styles.divisorVertical} />
          <View style={styles.itemResumo}>
            <Text style={styles.labelResumo}>Total Roda</Text>
            <Text style={styles.valorResumoVerde}>{formatarMoeda(valorTotalMesa)}</Text>
          </View>
        </View>
      )}

      {placar.length === 0 ? (
        <View style={styles.estadoVazio}>
          <Text style={styles.iconeVazio}>🎲</Text>
          <Text style={styles.tituloVazio}>Ninguém perdeu na Purrinha ainda</Text>
          <Text style={styles.subtituloVazio}>
            Quando você tocar no botão &quot;🎲 Purrinha&quot; no card de algum cliente, o histórico de derrotas e pagamentos aparecerá aqui.
          </Text>
        </View>
      ) : (
        <FlatList
          data={placar}
          keyExtractor={(item) => item.chaveCliente}
          contentContainerStyle={styles.lista}
          renderItem={({ item, index }) => {
            const pendente = item.valorPendentePurrinha > 0;
            const statusTexto = !item.contaAtiva
              ? 'CONTA FECHADA'
              : pendente
                ? 'EM ABERTO'
                : 'PURRINHA PAGA';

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
                          !item.contaAtiva
                            ? styles.badgeFechada
                            : pendente
                              ? styles.badgePendente
                              : styles.badgePaga,
                        ]}
                      >
                        <Text
                          style={[
                            styles.textoBadgeStatus,
                            !item.contaAtiva
                              ? styles.textoBadgeFechada
                              : pendente
                                ? styles.textoBadgePendente
                                : styles.textoBadgePaga,
                          ]}
                        >
                          {statusTexto}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.subtextoDetalhe}>
                      Perdeu {item.totalDerrotas} ({item.derrotasPagas}{' '}
                      {item.derrotasPagas === 1 ? 'paga' : 'pagas'} • {item.derrotasPendentes}{' '}
                      {item.derrotasPendentes === 1 ? 'pendente' : 'pendentes'})
                    </Text>

                    {item.contaAtiva && item.totalContaBar !== null && (
                      <Text style={styles.subtextoContaBar}>
                        Conta atual no bar: {formatarMoeda(item.totalContaBar)}
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    style={styles.botaoRemoverCard}
                    disabled={processando}
                    onPress={() => handleRemoverDoPlacar(item)}
                    accessibilityLabel={`Remover ${item.clienteNome} do placar`}
                  >
                    <Text style={styles.textoBotaoRemoverCard}>✕</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.rodapeCard}>
                  <View style={styles.valoresCard}>
                    <Text style={styles.textoTotalRodadas}>
                      Total combos: <Text style={styles.negrito}>{formatarMoeda(item.valorTotalPurrinha)}</Text>
                    </Text>
                    {pendente && (
                      <Text style={styles.textoValorPendente}>
                        A pagar: {formatarMoeda(item.valorPendentePurrinha)}
                      </Text>
                    )}
                  </View>

                  {pendente && item.pedidoIdAtivo !== null && (
                    <TouchableOpacity
                      style={[
                        styles.botaoQuitarPurrinha,
                        processando && styles.botaoDesabilitado,
                      ]}
                      disabled={processando}
                      onPress={() => handlePagarSomentePurrinha(item)}
                    >
                      <Text style={styles.textoBotaoQuitarPurrinha}>✓ PAGAR PURRINHA</Text>
                    </TouchableOpacity>
                  )}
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
    backgroundColor: '#F5F5F5',
  },
  barraSuperior: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    elevation: 2,
  },
  botaoVoltar: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#EEEEEE',
  },
  textoBotaoVoltar: {
    fontWeight: 'bold',
    color: '#424242',
    fontSize: 13,
  },
  tituloTela: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#E65100',
  },
  botaoLimpar: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#EF9A9A',
  },
  textoBotaoLimpar: {
    fontWeight: 'bold',
    color: '#D32F2F',
    fontSize: 11,
  },
  painelResumo: {
    backgroundColor: '#FFF3E0',
    margin: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FFB74D',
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
    backgroundColor: '#FFCC80',
  },
  labelResumo: {
    fontSize: 11,
    color: '#E65100',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  valorResumo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#212121',
    marginTop: 2,
  },
  textoPendente: {
    color: '#E65100',
  },
  valorResumoVerde: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2E7D32',
    marginTop: 2,
  },
  lista: {
    padding: 12,
  },
  cardPerdedor: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    elevation: 1,
  },
  linhaTopoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  posicaoBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFB74D',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textoPosicao: {
    fontWeight: 'bold',
    color: '#E65100',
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
    color: '#212121',
    textTransform: 'uppercase',
  },
  badgeStatus: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  badgePendente: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFB74D',
  },
  badgePaga: {
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
  },
  badgeFechada: {
    backgroundColor: '#EEEEEE',
    borderColor: '#BDBDBD',
  },
  textoBadgeStatus: {
    fontSize: 9,
    fontWeight: 'bold',
  },
  textoBadgePendente: {
    color: '#E65100',
  },
  textoBadgePaga: {
    color: '#2E7D32',
  },
  textoBadgeFechada: {
    color: '#616161',
  },
  subtextoDetalhe: {
    fontSize: 12,
    color: '#616161',
    marginTop: 4,
  },
  subtextoContaBar: {
    fontSize: 12,
    color: '#2E7D32',
    fontWeight: '600',
    marginTop: 2,
  },
  botaoRemoverCard: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoRemoverCard: {
    color: '#757575',
    fontWeight: 'bold',
    fontSize: 13,
  },
  rodapeCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    gap: 8,
  },
  valoresCard: {
    flex: 1,
  },
  textoTotalRodadas: {
    fontSize: 12,
    color: '#616161',
  },
  negrito: {
    fontWeight: 'bold',
    color: '#212121',
  },
  textoValorPendente: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#E65100',
    marginTop: 2,
  },
  botaoQuitarPurrinha: {
    backgroundColor: '#2E7D32',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoQuitarPurrinha: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 12,
  },
  estadoVazio: {
    flex: 1,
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
    color: '#424242',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtituloVazio: {
    fontSize: 14,
    color: '#757575',
    textAlign: 'center',
    lineHeight: 20,
  },
});
