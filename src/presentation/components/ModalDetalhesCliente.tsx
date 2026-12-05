import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Cliente } from '../../domain/entities/Cliente';
import { ItemPedido } from '../../domain/entities/ItemPedido';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import { formatarMoeda } from '../../domain/utils/moeda';

interface ModalDetalhesClienteProps {
  visivel: boolean;
  cliente: Cliente | null;
  produtosCardapio: Produto[];
  aoFecharModal: () => void;
  aoBuscarProduto: (termo: string) => void;
  aoAdicionarProduto: (pedidoId: number, produtoId: number, quantidade: number) => Promise<void>;
  aoAjustarQuantidadeItem: (pedidoId: number, itemId: number, delta: number) => Promise<void>;
  aoPagarSomentePurrinha: (cliente: Cliente) => Promise<void>;
  aoEstornarRodadaPurrinha: (rodada: RodadaPurrinha) => Promise<void>;
  aoFinalizarConta: (cliente: Cliente) => void;
}

export const ModalDetalhesCliente: React.FC<ModalDetalhesClienteProps> = ({
  visivel,
  cliente,
  produtosCardapio,
  aoFecharModal,
  aoBuscarProduto,
  aoAdicionarProduto,
  aoAjustarQuantidadeItem,
  aoPagarSomentePurrinha,
  aoEstornarRodadaPurrinha,
  aoFinalizarConta,
}) => {
  const [modoAdicao, setModoAdicao] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const [produtoSelecionado, setProdutoSelecionado] = useState<Produto | null>(null);
  const [quantidade, setQuantidade] = useState(1);
  const [enviando, setEnviando] = useState(false);

  if (!cliente) return null;

  const pedido = cliente.getPedido();
  const itensConsumidos = pedido.getItens();
  const rodadasPurrinha = pedido.getRodadasPurrinha();
  const rodadasPendentes = pedido.getRodadasPurrinhaPendentes();
  const derrotasPagas = pedido.getDerrotasPurrinhaPagas();
  const valorPurrinhaPendente = pedido.calcularTotalPurrinhaPendente();
  const totalGeral = cliente.getTotalConsumo();

  const handleDigitarBusca = (texto: string) => {
    setTermoBusca(texto);
    aoBuscarProduto(texto);
  };

  const handleConfirmarAdicao = async () => {
    if (!produtoSelecionado || enviando) return;

    setEnviando(true);
    try {
      await aoAdicionarProduto(pedido.getId(), produtoSelecionado.getId(), quantidade);
      setModoAdicao(false);
      setProdutoSelecionado(null);
      setQuantidade(1);
      setTermoBusca('');
    } finally {
      setEnviando(false);
    }
  };

  const executarAjusteItem = async (item: ItemPedido, delta: number) => {
    if (enviando) return;
    setEnviando(true);
    try {
      await aoAjustarQuantidadeItem(pedido.getId(), item.getId(), delta);
    } finally {
      setEnviando(false);
    }
  };

  const handleDiminuirItem = (item: ItemPedido) => {
    if (enviando) return;
    if (item.getQuantidade() <= 1) {
      Alert.alert(
        'Remover Item',
        `Remover "${item.getProduto().getNome()}" da comanda e devolver 1 unidade ao estoque?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Remover',
            style: 'destructive',
            onPress: () => {
              void executarAjusteItem(item, -1);
            },
          },
        ]
      );
      return;
    }
    void executarAjusteItem(item, -1);
  };

  const handleConfirmarPagarSomentePurrinha = () => {
    if (enviando || rodadasPendentes.length === 0) return;

    Alert.alert(
      'Quitar Somente a Purrinha',
      `Confirmar pagamento de ${formatarMoeda(valorPurrinhaPendente)} (${rodadasPendentes.length} ${rodadasPendentes.length === 1 ? 'combo' : 'combos'}) para "${cliente.getNome()}"?\n\nA comanda do bar continuará aberta e o cliente poderá continuar jogando.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: `Quitar (${formatarMoeda(valorPurrinhaPendente)})`,
          onPress: async () => {
            setEnviando(true);
            try {
              await aoPagarSomentePurrinha(cliente);
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  const handleEstornarUltimaPurrinha = () => {
    if (enviando || rodadasPendentes.length === 0) return;
    const ultimaRodada = rodadasPendentes[0];

    Alert.alert(
      'Estornar Rodada de Purrinha',
      `Cancelar a última derrota de "${cliente.getNome()}" (${ultimaRodada.getQuantidade()}x ${ultimaRodada.getProdutoNome()} — ${formatarMoeda(ultimaRodada.calcularValorAtual())}) e devolver as unidades ao estoque?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Estornar',
          style: 'destructive',
          onPress: async () => {
            setEnviando(true);
            try {
              await aoEstornarRodadaPurrinha(ultimaRodada);
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visivel}
      animationType="slide"
      transparent={true}
      onRequestClose={aoFecharModal}
    >
      <KeyboardAvoidingView
        style={styles.fundoEscuro}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.containerModal}>
          <View style={styles.cabecalho}>
            <Text style={styles.tituloCliente} numberOfLines={1}>
              {cliente.getNome()}
            </Text>
            <TouchableOpacity onPress={aoFecharModal} style={styles.botaoFecharModal}>
              <Text style={styles.textoBotaoFecharModal}>✕</Text>
            </TouchableOpacity>
          </View>

          {!modoAdicao ? (
            <View style={styles.conteudo}>
              <Text style={styles.subtituloSecao}>Itens Consumidos</Text>

              {itensConsumidos.length === 0 ? (
                <View style={styles.estadoVazio}>
                  <Text style={styles.textoVazio}>
                    {rodadasPurrinha.length > 0
                      ? 'Nenhum consumo avulso adicionado.'
                      : 'Nenhum item adicionado ainda.'}
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={itensConsumidos}
                  keyExtractor={(item) => String(item.getId() || item.getProduto().getId())}
                  renderItem={({ item }) => {
                    const prod = item.getProduto();
                    const promoAplicada =
                      prod.temPromocaoAtiva() && item.getQuantidade() >= prod.getQtdPromocao();

                    return (
                      <View style={styles.linhaItem}>
                        <View style={styles.infoItem}>
                          <Text style={styles.nomeItem}>{prod.getNome()}</Text>
                          <Text style={styles.detalheUnitario}>
                            {item.getQuantidade()}x {formatarMoeda(prod.getPreco())}
                            {promoAplicada
                              ? ` (Promo ${prod.getQtdPromocao()} por ${formatarMoeda(prod.getPrecoPromocao())})`
                              : ''}
                          </Text>
                        </View>

                        <View style={styles.direitaItem}>
                          <Text style={styles.subtotalItem}>
                            {formatarMoeda(item.calculaSubtotal())}
                          </Text>
                          <View style={styles.controlesItemMini}>
                            <TouchableOpacity
                              style={[
                                styles.botaoMini,
                                styles.botaoMiniMenos,
                                enviando && styles.botaoDesabilitado,
                              ]}
                              disabled={enviando}
                              onPress={() => handleDiminuirItem(item)}
                            >
                              <Text style={styles.textoBotaoMiniMenos}>−</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[
                                styles.botaoMini,
                                styles.botaoMiniMais,
                                enviando && styles.botaoDesabilitado,
                              ]}
                              disabled={enviando}
                              onPress={() => {
                                void executarAjusteItem(item, 1);
                              }}
                            >
                              <Text style={styles.textoBotaoMiniMais}>+</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>
                    );
                  }}
                />
              )}

              {rodadasPurrinha.length > 0 && (
                <View style={styles.blocoPurrinha}>
                  <View style={styles.cabecalhoPurrinha}>
                    <Text style={styles.tituloPurrinha}>🎲 PURRINHA NA COMANDA</Text>
                    <Text style={styles.valorPurrinhaResumo}>
                      {valorPurrinhaPendente > 0
                        ? formatarMoeda(valorPurrinhaPendente)
                        : 'QUITADA'}
                    </Text>
                  </View>

                  <Text style={styles.detalhePurrinha}>
                    {rodadasPendentes.length}{' '}
                    {rodadasPendentes.length === 1 ? 'combo pendente' : 'combos pendentes'}
                    {derrotasPagas > 0
                      ? ` • ${derrotasPagas} ${derrotasPagas === 1 ? 'já pago' : 'já pagos'}`
                      : ''}
                  </Text>

                  {rodadasPendentes.length > 0 && (
                    <View style={styles.acoesPurrinha}>
                      <TouchableOpacity
                        style={[
                          styles.botaoPagarPurrinha,
                          enviando && styles.botaoDesabilitado,
                        ]}
                        disabled={enviando}
                        onPress={handleConfirmarPagarSomentePurrinha}
                      >
                        <Text style={styles.textoBotaoPagarPurrinha}>
                          ✓ PAGAR SÓ PURRINHA
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.botaoEstornarPurrinha,
                          enviando && styles.botaoDesabilitado,
                        ]}
                        disabled={enviando}
                        onPress={handleEstornarUltimaPurrinha}
                      >
                        <Text style={styles.textoBotaoEstornarPurrinha}>DESFAZER -1</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}

              <View style={styles.rodapeComanda}>
                <View style={styles.linhaTotal}>
                  <Text style={styles.labelTotal}>TOTAL A PAGAR:</Text>
                  <Text style={styles.valorTotal}>{formatarMoeda(totalGeral)}</Text>
                </View>

                <View style={styles.botoesAcao}>
                  <TouchableOpacity
                    style={[styles.botao, styles.botaoAdicionarProduto]}
                    disabled={enviando}
                    onPress={() => {
                      aoBuscarProduto('');
                      setModoAdicao(true);
                    }}
                  >
                    <Text style={styles.textoBotaoAdicionar}>+ PRODUTO</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.botao, styles.botaoFinalizarConta]}
                    disabled={enviando}
                    onPress={() => {
                      aoFecharModal();
                      aoFinalizarConta(cliente);
                    }}
                  >
                    <Text style={styles.textoBotaoFinalizar}>✓ PAGO / FECHAR</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.conteudo}>
              <View style={styles.barraPesquisaContainer}>
                <Text style={styles.iconeLupa}>🔍</Text>
                <TextInput
                  style={styles.inputPesquisa}
                  placeholder="Digite o nome do produto..."
                  value={termoBusca}
                  onChangeText={handleDigitarBusca}
                  autoFocus={true}
                />
              </View>

              <FlatList
                data={produtosCardapio}
                keyExtractor={(prod) => String(prod.getId())}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={
                  <Text style={styles.textoVazio}>Nenhum produto encontrado.</Text>
                }
                renderItem={({ item: prod }) => {
                  const selecionado = produtoSelecionado?.getId() === prod.getId();
                  return (
                    <TouchableOpacity
                      style={[
                        styles.itemBusca,
                        selecionado && styles.itemBuscaSelecionado,
                      ]}
                      onPress={() => setProdutoSelecionado(prod)}
                    >
                      <View style={styles.infoBusca}>
                        <Text style={styles.nomeProdutoBusca}>{prod.getNome()}</Text>
                        <Text style={styles.estoqueProdutoBusca}>
                          Estoque: {prod.getQuantidadeEstoque()}
                          {prod.temPromocaoAtiva()
                            ? ` • Promo: ${prod.getQtdPromocao()} por ${formatarMoeda(prod.getPrecoPromocao())}`
                            : ''}
                        </Text>
                      </View>
                      <Text style={styles.precoProdutoBusca}>
                        {formatarMoeda(prod.getPreco())}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />

              {produtoSelecionado && (
                <View style={styles.painelQuantidade}>
                  <Text style={styles.labelQuantidade} numberOfLines={1}>
                    Quantidade ({produtoSelecionado.getNome()}):
                  </Text>
                  <View style={styles.controlesQuantidade}>
                    <TouchableOpacity
                      style={styles.botaoQtd}
                      disabled={enviando}
                      onPress={() => setQuantidade((q) => Math.max(1, q - 1))}
                    >
                      <Text style={styles.textoBotaoQtd}>-</Text>
                    </TouchableOpacity>

                    <Text style={styles.valorQuantidade}>{quantidade}</Text>

                    <TouchableOpacity
                      style={styles.botaoQtd}
                      disabled={enviando}
                      onPress={() => setQuantidade((q) => q + 1)}
                    >
                      <Text style={styles.textoBotaoQtd}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <View style={styles.botoesAcao}>
                <TouchableOpacity
                  style={[styles.botao, styles.botaoVoltar]}
                  disabled={enviando}
                  onPress={() => setModoAdicao(false)}
                >
                  <Text style={styles.textoBotaoVoltar}>VOLTAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botao,
                    styles.botaoConfirmarAdicao,
                    (!produtoSelecionado || enviando) && styles.botaoDesabilitado,
                  ]}
                  disabled={!produtoSelecionado || enviando}
                  onPress={handleConfirmarAdicao}
                >
                  <Text style={styles.textoBotaoConfirmar}>
                    {enviando ? 'SALVANDO...' : 'CONFIRMAR'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  fundoEscuro: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  containerModal: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    minHeight: '75%',
    maxHeight: '92%',
    padding: 16,
  },
  cabecalho: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    paddingBottom: 12,
    marginBottom: 12,
  },
  tituloCliente: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2E7D32',
    textTransform: 'uppercase',
    flex: 1,
    marginRight: 12,
  },
  botaoFecharModal: {
    padding: 6,
  },
  textoBotaoFecharModal: {
    fontSize: 20,
    color: '#757575',
    fontWeight: 'bold',
  },
  conteudo: {
    flex: 1,
    justifyContent: 'space-between',
  },
  subtituloSecao: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#757575',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  estadoVazio: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 80,
  },
  textoVazio: {
    color: '#9E9E9E',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 16,
  },
  linhaItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  infoItem: {
    flex: 1,
    marginRight: 8,
  },
  nomeItem: {
    fontSize: 15,
    fontWeight: '600',
    color: '#212121',
  },
  detalheUnitario: {
    fontSize: 12,
    color: '#2E7D32',
    marginTop: 2,
  },
  direitaItem: {
    alignItems: 'flex-end',
    gap: 6,
  },
  subtotalItem: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#212121',
  },
  controlesItemMini: {
    flexDirection: 'row',
    gap: 6,
  },
  botaoMini: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  botaoMiniMenos: {
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
  },
  textoBotaoMiniMenos: {
    color: '#D32F2F',
    fontWeight: 'bold',
    fontSize: 16,
    lineHeight: 18,
  },
  botaoMiniMais: {
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
  },
  textoBotaoMiniMais: {
    color: '#2E7D32',
    fontWeight: 'bold',
    fontSize: 16,
    lineHeight: 18,
  },
  blocoPurrinha: {
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFD54F',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  cabecalhoPurrinha: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tituloPurrinha: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#E65100',
  },
  valorPurrinhaResumo: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#E65100',
  },
  detalhePurrinha: {
    fontSize: 12,
    color: '#6D4C41',
    marginTop: 3,
  },
  acoesPurrinha: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  botaoPagarPurrinha: {
    flex: 1,
    backgroundColor: '#E65100',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
  },
  textoBotaoPagarPurrinha: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  botaoEstornarPurrinha: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EF9A9A',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
  },
  textoBotaoEstornarPurrinha: {
    color: '#D32F2F',
    fontSize: 12,
    fontWeight: 'bold',
  },
  rodapeComanda: {
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
    paddingTop: 12,
    marginTop: 10,
  },
  linhaTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  labelTotal: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#424242',
  },
  valorTotal: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  botoesAcao: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 8,
  },
  botao: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoAdicionarProduto: {
    backgroundColor: '#E3F2FD',
    borderWidth: 1,
    borderColor: '#1976D2',
  },
  textoBotaoAdicionar: {
    color: '#1976D2',
    fontWeight: 'bold',
    fontSize: 14,
  },
  botaoFinalizarConta: {
    backgroundColor: '#2E7D32',
  },
  textoBotaoFinalizar: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
  },
  barraPesquisaContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  iconeLupa: {
    fontSize: 18,
    marginRight: 8,
  },
  inputPesquisa: {
    flex: 1,
    height: 44,
    fontSize: 16,
    color: '#212121',
  },
  itemBusca: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    marginBottom: 8,
    backgroundColor: '#FAFAFA',
  },
  itemBuscaSelecionado: {
    borderColor: '#1976D2',
    backgroundColor: '#E3F2FD',
  },
  infoBusca: {
    flex: 1,
    marginRight: 8,
  },
  nomeProdutoBusca: {
    fontSize: 16,
    fontWeight: '600',
    color: '#212121',
  },
  estoqueProdutoBusca: {
    fontSize: 12,
    color: '#757575',
    marginTop: 2,
  },
  precoProdutoBusca: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  painelQuantidade: {
    backgroundColor: '#F5F5F5',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  labelQuantidade: {
    fontSize: 14,
    fontWeight: '600',
    color: '#424242',
    flex: 1,
    marginRight: 8,
  },
  controlesQuantidade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  botaoQtd: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1976D2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoQtd: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  valorQuantidade: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#212121',
    minWidth: 24,
    textAlign: 'center',
  },
  botaoVoltar: {
    backgroundColor: '#EEEEEE',
  },
  textoBotaoVoltar: {
    color: '#424242',
    fontWeight: 'bold',
  },
  botaoConfirmarAdicao: {
    backgroundColor: '#1976D2',
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoConfirmar: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
