import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Credito,
  MovimentacaoCredito,
  ResumoCreditoCliente,
} from '../../domain/entities/Credito';
import { Produto } from '../../domain/entities/Produto';
import { ControlarCardapioEstoqueUseCase } from '../../domain/usecases/ControlarCardapioEstoqueUseCase';
import { GerenciarCreditosUseCase } from '../../domain/usecases/GerenciarCreditosUseCase';
import { normalizarChaveCliente } from '../../domain/utils/clienteChave';
import { formatarDataCurta } from '../../domain/utils/datas';
import { formatarMoeda, parsearDecimalSeguro } from '../../domain/utils/moeda';
import { MenuLateral, TelaApp } from '../components/MenuLateral';
import {
  obterClientesEmCache,
  obterCreditosEmCache,
  obterProdutosEmCache,
  salvarCreditosEmCache,
  salvarProdutosEmCache,
} from '../state/cacheSessao';
import { colors } from '../../theme/colors';

interface TelaCreditosProps {
  gerenciarCreditosUC: GerenciarCreditosUseCase;
  controlarCardapioUC: ControlarCardapioEstoqueUseCase;
  aoNavegar: (destino: TelaApp) => void;
  aoSair: () => Promise<void>;
}

type AbaNovoCredito = 'DINHEIRO' | 'ITEM';

function formatarDescricaoMovimentacao(mov: MovimentacaoCredito): string {
  const nomeProd = mov.getProdutoNomeSnapshot() ?? 'Item';
  switch (mov.getTipoMovimentacao()) {
    case 'ADICAO_DINHEIRO':
      return `+ ${formatarMoeda(mov.getValor())} de crédito`;
    case 'USO_DINHEIRO':
      return `- ${formatarMoeda(mov.getValor())} abatido na comanda`;
    case 'ADICAO_ITEM':
      return `+ ${mov.getQuantidade()}x ${nomeProd}`;
    case 'CONVERSAO_ITEM_COMANDA':
      return `+ ${mov.getQuantidade()}x ${nomeProd} (guardado da comanda)`;
    case 'RESGATE_ITEM':
      return `- ${mov.getQuantidade()}x ${nomeProd} (entregue)`;
  }
}

export const TelaCreditos: React.FC<TelaCreditosProps> = ({
  gerenciarCreditosUC,
  controlarCardapioUC,
  aoNavegar,
  aoSair,
}) => {
  const [resumos, setResumos] = useState<ResumoCreditoCliente[]>(
    () => obterCreditosEmCache() ?? []
  );
  const [produtos, setProdutos] = useState<Produto[]>(() => obterProdutosEmCache() ?? []);
  const [carregandoInicial, setCarregandoInicial] = useState(
    () => obterCreditosEmCache() === null
  );
  const [atualizando, setAtualizando] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [menuVisivel, setMenuVisivel] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const [mostrarZerados, setMostrarZerados] = useState(false);

  const [modalNovoVisivel, setModalNovoVisivel] = useState(false);
  const [abaNovo, setAbaNovo] = useState<AbaNovoCredito>('DINHEIRO');
  const [nomeClienteInput, setNomeClienteInput] = useState('');
  const [valorDinheiroTexto, setValorDinheiroTexto] = useState('');
  const [observacaoTexto, setObservacaoTexto] = useState('');
  const [produtoSelecionado, setProdutoSelecionado] = useState<Produto | null>(null);
  const [qtdItemNovo, setQtdItemNovo] = useState(1);

  const [clienteHistoricoChave, setClienteHistoricoChave] = useState<string | null>(null);

  const insets = useSafeAreaInsets();

  const carregarDados = useCallback(async () => {
    try {
      const [listaCreditos, listaProdutos] = await Promise.all([
        gerenciarCreditosUC.listarCreditosPorCliente(),
        controlarCardapioUC.listarCardapio(),
      ]);
      salvarCreditosEmCache(listaCreditos);
      salvarProdutosEmCache(listaProdutos);
      setResumos(listaCreditos);
      setProdutos(listaProdutos);
      setCarregandoInicial(false);
    } catch (erro: unknown) {
      setCarregandoInicial(false);
      const msg = erro instanceof Error ? erro.message : 'Não foi possível carregar os créditos.';
      Alert.alert('Erro', msg);
    }
  }, [gerenciarCreditosUC, controlarCardapioUC]);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      try {
        const [listaCreditos, listaProdutos] = await Promise.all([
          gerenciarCreditosUC.listarCreditosPorCliente(),
          controlarCardapioUC.listarCardapio(),
        ]);
        if (!ativo) return;
        salvarCreditosEmCache(listaCreditos);
        salvarProdutosEmCache(listaProdutos);
        setResumos(listaCreditos);
        setProdutos(listaProdutos);
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : 'Não foi possível carregar os créditos.';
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
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active' && ativo) {
        void carregar();
      }
    });

    return () => {
      ativo = false;
      sub.remove();
    };
  }, [gerenciarCreditosUC, controlarCardapioUC]);

  const handleAtualizar = async () => {
    if (atualizando) return;
    setAtualizando(true);
    try {
      await carregarDados();
    } finally {
      setAtualizando(false);
    }
  };

  const nomesSugeridos = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const r of resumos) {
      mapa.set(r.chaveCliente, r.clienteNome);
    }
    for (const c of obterClientesEmCache() ?? []) {
      const chave = normalizarChaveCliente(c.getNome());
      if (chave && !mapa.has(chave)) {
        mapa.set(chave, c.getNome());
      }
    }
    const lista = Array.from(mapa.values()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
    );
    const filtro = normalizarChaveCliente(nomeClienteInput);
    if (!filtro) return lista.slice(0, 6);
    return lista
      .filter((nome) => {
        const chave = normalizarChaveCliente(nome);
        return chave.includes(filtro) && chave !== filtro;
      })
      .slice(0, 6);
  }, [resumos, nomeClienteInput]);

  const resumosFiltrados = useMemo(() => {
    const filtro = normalizarChaveCliente(termoBusca);
    return resumos.filter((r) => {
      if (!mostrarZerados && !r.temSaldoAtivo) return false;
      if (!filtro) return true;
      return r.chaveCliente.includes(filtro);
    });
  }, [resumos, termoBusca, mostrarZerados]);

  const totalClientesAtivos = useMemo(
    () => resumos.filter((r) => r.temSaldoAtivo).length,
    [resumos]
  );

  const qtdItensReposicao = useMemo(
    () => produtos.filter((p) => p.precisaReposicao()).length,
    [produtos]
  );

  const resumoHistoricoAtual = useMemo(
    () => (clienteHistoricoChave ? resumos.find((r) => r.chaveCliente === clienteHistoricoChave) ?? null : null),
    [resumos, clienteHistoricoChave]
  );

  const abrirModalNovoCredito = (nomeInicial: string = '') => {
    setAbaNovo('DINHEIRO');
    setNomeClienteInput(nomeInicial);
    setValorDinheiroTexto('');
    setObservacaoTexto('');
    setProdutoSelecionado(produtos[0] ?? null);
    setQtdItemNovo(1);
    setModalNovoVisivel(true);
  };

  const handleSalvarNovoCredito = async () => {
    if (processando) return;

    const nomeLimpo = nomeClienteInput.trim();
    if (!normalizarChaveCliente(nomeLimpo)) {
      Alert.alert('Atenção', 'Informe o nome do cliente.');
      return;
    }

    if (abaNovo === 'DINHEIRO') {
      const valorNum = parsearDecimalSeguro(valorDinheiroTexto);
      if (Number.isNaN(valorNum) || valorNum <= 0) {
        Alert.alert('Atenção', 'Informe um valor válido maior que zero (ex: 50,00).');
        return;
      }

      setProcessando(true);
      try {
        await gerenciarCreditosUC.adicionarCreditoDinheiro(nomeLimpo, valorNum, observacaoTexto);
        setModalNovoVisivel(false);
        await carregarDados();
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : 'Falha ao salvar crédito.';
        Alert.alert('Erro', msg);
      } finally {
        setProcessando(false);
      }
      return;
    }

    if (!produtoSelecionado) {
      Alert.alert('Atenção', 'Selecione um produto do cardápio para o crédito de item.');
      return;
    }

    setProcessando(true);
    try {
      await gerenciarCreditosUC.adicionarCreditoItem(
        nomeLimpo,
        produtoSelecionado.getId(),
        qtdItemNovo,
        observacaoTexto
      );
      setModalNovoVisivel(false);
      await carregarDados();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Falha ao salvar crédito de item.';
      Alert.alert('Erro', msg);
    } finally {
      setProcessando(false);
    }
  };

  const handleResgatarItem = (clienteNome: string, creditoItem: Credito) => {
    if (processando || creditoItem.getQuantidadeDisponivel() <= 0) return;

    Alert.alert(
      'Entregar Item de Crédito',
      `Entregar 1x ${creditoItem.getProdutoNome()} para "${clienteNome}"?\n\nIsso descontará 1 unidade do crédito e 1 unidade do estoque físico da geladeira.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Entregar (-1)',
          onPress: async () => {
            setProcessando(true);
            try {
              const res = await gerenciarCreditosUC.resgatarCreditoItem(creditoItem.getId(), 1);
              if (res.emitirAlertaEstoqueZerado && res.mensagemAlerta) {
                Alert.alert('Aviso de Estoque', res.mensagemAlerta);
              }
              await carregarDados();
            } catch (erro: unknown) {
              const msg = erro instanceof Error ? erro.message : 'Falha ao resgatar item.';
              Alert.alert('Erro', msg);
            } finally {
              setProcessando(false);
            }
          },
        },
      ]
    );
  };

  const handleEstornarMovimentacao = (mov: MovimentacaoCredito) => {
    if (processando || mov.isEstornada()) return;

    Alert.alert(
      'Estornar Movimentação',
      `Deseja estornar "${formatarDescricaoMovimentacao(mov)}" (${formatarDataCurta(mov.getData())})?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Estornar',
          style: 'destructive',
          onPress: async () => {
            setProcessando(true);
            try {
              await gerenciarCreditosUC.estornarMovimentacao(mov.getId());
              await carregarDados();
            } catch (erro: unknown) {
              const msg = erro instanceof Error ? erro.message : 'Não foi possível estornar.';
              Alert.alert('Atenção', msg);
            } finally {
              setProcessando(false);
            }
          },
        },
      ]
    );
  };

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
          <Text style={styles.tituloTela}>Créditos</Text>
        </View>

        <View style={styles.botoesTopo}>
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
        telaAtual="CREDITOS"
        desabilitado={processando}
        qtdItensReposicao={qtdItensReposicao}
        qtdClientesComCredito={totalClientesAtivos}
        aoFechar={() => setMenuVisivel(false)}
        aoNavegar={aoNavegar}
        aoSair={handleConfirmarLogout}
      />

      <View style={styles.barraFiltro}>
        <View style={styles.caixaBusca}>
          <MaterialCommunityIcons name="magnify" size={18} color={colors.textSecondary} />
          <TextInput
            style={styles.inputBusca}
            placeholder="Buscar cliente com crédito..."
            placeholderTextColor={colors.textSecondary}
            value={termoBusca}
            onChangeText={setTermoBusca}
          />
          {termoBusca.length > 0 && (
            <TouchableOpacity onPress={() => setTermoBusca('')} hitSlop={6}>
              <MaterialCommunityIcons name="close-circle" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={[styles.chipZerados, mostrarZerados && styles.chipZeradosAtivo]}
          onPress={() => setMostrarZerados((prev) => !prev)}
        >
          <Text style={[styles.textoChipZerados, mostrarZerados && styles.textoChipZeradosAtivo]}>
            {mostrarZerados ? 'TODOS' : 'ATIVOS'}
          </Text>
        </TouchableOpacity>
      </View>

      {carregandoInicial && resumos.length === 0 ? (
        <View style={styles.estadoCarregando}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.textoCarregando}>Carregando créditos...</Text>
        </View>
      ) : resumosFiltrados.length === 0 ? (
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
          <Text style={styles.iconeVazio}>💳</Text>
          <Text style={styles.tituloVazio}>
            {termoBusca.trim() ? 'Nenhum cliente encontrado' : 'Nenhum crédito ativo'}
          </Text>
          <Text style={styles.subtituloVazio}>
            Toque no botão &quot;+&quot; abaixo para registrar crédito em dinheiro ou unidades guardadas para um cliente.
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          data={resumosFiltrados}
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
          renderItem={({ item }) => {
            const itensComSaldo = item.creditosItens.filter((c) => c.getQuantidadeDisponivel() > 0);
            return (
              <View style={styles.cardCliente}>
                <View style={styles.topoCard}>
                  <Text style={styles.nomeCliente} numberOfLines={1}>
                    {item.clienteNome}
                  </Text>
                  <View style={styles.acoesTopoCard}>
                    <TouchableOpacity
                      style={styles.botaoMiniCard}
                      disabled={processando}
                      onPress={() => abrirModalNovoCredito(item.clienteNome)}
                    >
                      <Text style={styles.textoBotaoMiniCard}>+ CRÉDITO</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.botaoHistorico}
                      disabled={processando}
                      onPress={() => setClienteHistoricoChave(item.chaveCliente)}
                    >
                      <Text style={styles.textoBotaoHistorico}>HISTÓRICO</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {item.saldoDinheiro > 0 && (
                  <View style={styles.blocoDinheiro}>
                    <Text style={styles.labelDinheiro}>Saldo em dinheiro</Text>
                    <Text style={styles.valorDinheiro}>{formatarMoeda(item.saldoDinheiro)}</Text>
                  </View>
                )}

                {itensComSaldo.length > 0 && (
                  <View style={styles.blocoItens}>
                    <Text style={styles.labelSecaoItens}>Itens guardados</Text>
                    {itensComSaldo.map((creditoItem) => (
                      <View key={String(creditoItem.getId())} style={styles.linhaItemCredito}>
                        <View style={styles.infoItemCredito}>
                          <Text style={styles.qtdItemCredito}>
                            {creditoItem.getQuantidadeDisponivel()}x
                          </Text>
                          <Text style={styles.nomeItemCredito} numberOfLines={1}>
                            {creditoItem.getProdutoNome()}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[
                            styles.botaoEntregar,
                            processando && styles.botaoDesabilitado,
                          ]}
                          disabled={processando}
                          onPress={() => handleResgatarItem(item.clienteNome, creditoItem)}
                        >
                          <Text style={styles.textoBotaoEntregar}>ENTREGAR (-1)</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {!item.temSaldoAtivo && (
                  <Text style={styles.textoSemSaldo}>Saldo zerado (histórico disponível)</Text>
                )}
              </View>
            );
          }}
        />
      )}

      <TouchableOpacity
        style={styles.botaoFlutuanteMais}
        activeOpacity={0.85}
        disabled={processando}
        onPress={() => abrirModalNovoCredito()}
      >
        <Text style={styles.iconeMais}>+</Text>
      </TouchableOpacity>

      <Modal
        visible={modalNovoVisivel}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={() => {
          if (!processando) setModalNovoVisivel(false);
        }}
      >
        <KeyboardAvoidingView style={styles.fundoModal} behavior="padding">
          <ScrollView
            style={styles.scrollModalView}
            contentContainerStyle={[
              styles.scrollModal,
              {
                paddingTop: insets.top + 20,
                paddingBottom: Math.max(insets.bottom, 24),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.caixaModal}>
              <Text style={styles.tituloModal}>Novo Crédito</Text>

              <View style={styles.abasContainer}>
                <TouchableOpacity
                  style={[styles.aba, abaNovo === 'DINHEIRO' && styles.abaAtiva]}
                  onPress={() => setAbaNovo('DINHEIRO')}
                >
                  <Text style={[styles.textoAba, abaNovo === 'DINHEIRO' && styles.textoAbaAtiva]}>
                    💵 DINHEIRO (R$)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.aba, abaNovo === 'ITEM' && styles.abaAtiva]}
                  onPress={() => setAbaNovo('ITEM')}
                >
                  <Text style={[styles.textoAba, abaNovo === 'ITEM' && styles.textoAbaAtiva]}>
                    🍺 ITEM (UNIDADES)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.labelInput}>Nome do Cliente</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex: Gustavo"
                placeholderTextColor={colors.textSecondary}
                value={nomeClienteInput}
                onChangeText={setNomeClienteInput}
              />

              {nomesSugeridos.length > 0 && (
                <View style={styles.chipsSugestao}>
                  {nomesSugeridos.map((nomeSug) => (
                    <TouchableOpacity
                      key={nomeSug}
                      style={styles.chipSugestao}
                      onPress={() => setNomeClienteInput(nomeSug)}
                    >
                      <Text style={styles.textoChipSugestao}>{nomeSug}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {abaNovo === 'DINHEIRO' ? (
                <>
                  <Text style={styles.labelInput}>Valor deixado em crédito (R$)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: 50,00"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={valorDinheiroTexto}
                    onChangeText={setValorDinheiroTexto}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.labelInput}>Produto</Text>
                  {produtos.length === 0 ? (
                    <Text style={styles.avisoSemProdutos}>
                      Cadastre produtos no Cardápio antes de criar crédito de item.
                    </Text>
                  ) : (
                    <ScrollView
                      horizontal={true}
                      showsHorizontalScrollIndicator={false}
                      style={styles.listaProdutosH}
                      contentContainerStyle={styles.listaProdutosHConteudo}
                      keyboardShouldPersistTaps="handled"
                    >
                      {produtos.map((prod) => {
                        const sel = produtoSelecionado?.getId() === prod.getId();
                        return (
                          <TouchableOpacity
                            key={String(prod.getId())}
                            style={[styles.chipProduto, sel && styles.chipProdutoAtivo]}
                            onPress={() => setProdutoSelecionado(prod)}
                          >
                            <Text
                              style={[
                                styles.textoChipProduto,
                                sel && styles.textoChipProdutoAtivo,
                              ]}
                            >
                              {prod.getNome()}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}

                  <View style={styles.painelQtd}>
                    <Text style={styles.labelQtd}>Quantidade de unidades:</Text>
                    <View style={styles.controlesQtd}>
                      <TouchableOpacity
                        style={styles.botaoQtd}
                        onPress={() => setQtdItemNovo((q) => Math.max(1, q - 1))}
                      >
                        <Text style={styles.textoBotaoQtd}>−</Text>
                      </TouchableOpacity>
                      <Text style={styles.valorQtd}>{qtdItemNovo}</Text>
                      <TouchableOpacity
                        style={styles.botaoQtd}
                        onPress={() => setQtdItemNovo((q) => q + 1)}
                      >
                        <Text style={styles.textoBotaoQtd}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={styles.notaEstoque}>
                    O estoque físico da geladeira só será baixado quando o cliente resgatar o item.
                  </Text>
                </>
              )}

              <Text style={styles.labelInput}>Observação (Opcional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex: Pagou promo de 3 e bebeu 1"
                placeholderTextColor={colors.textSecondary}
                value={observacaoTexto}
                onChangeText={setObservacaoTexto}
              />

              <View style={styles.botoesModal}>
                <TouchableOpacity
                  style={[styles.botaoModal, styles.botaoCancelar]}
                  disabled={processando}
                  onPress={() => setModalNovoVisivel(false)}
                >
                  <Text style={styles.textoBotaoCancelar}>CANCELAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botaoModal,
                    styles.botaoSalvar,
                    processando && styles.botaoDesabilitado,
                  ]}
                  disabled={processando}
                  onPress={() => {
                    void handleSalvarNovoCredito();
                  }}
                >
                  <Text style={styles.textoBotaoSalvar}>
                    {processando ? 'SALVANDO...' : 'SALVAR'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={resumoHistoricoAtual !== null}
        transparent={true}
        animationType="slide"
        statusBarTranslucent={true}
        onRequestClose={() => {
          if (!processando) setClienteHistoricoChave(null);
        }}
      >
        <View style={styles.fundoModalHistorico}>
          <View
            style={[
              styles.caixaHistorico,
              {
                marginTop: insets.top + 48,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={styles.cabecalhoHistorico}>
              <View style={styles.infoCabecalhoHistorico}>
                <Text style={styles.tituloHistorico} numberOfLines={1}>
                  Histórico — {resumoHistoricoAtual?.clienteNome}
                </Text>
                <Text style={styles.subtituloHistorico}>
                  Toque em &quot;Estornar&quot; para desfazer um lançamento incorreto.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setClienteHistoricoChave(null)}
                hitSlop={8}
                style={styles.botaoFecharHistorico}
              >
                <Text style={styles.textoFecharHistorico}>✕</Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={resumoHistoricoAtual?.movimentacoes ?? []}
              keyExtractor={(m) => String(m.getId())}
              ListEmptyComponent={
                <Text style={styles.textoSemMov}>Nenhuma movimentação registrada.</Text>
              }
              renderItem={({ item: mov }) => {
                const estornada = mov.isEstornada();
                return (
                  <View style={[styles.linhaMov, estornada && styles.linhaMovEstornada]}>
                    <View style={styles.infoMov}>
                      <Text style={[styles.descMov, estornada && styles.descMovEstornada]}>
                        {formatarDescricaoMovimentacao(mov)}
                      </Text>
                      <Text style={styles.metaMov}>
                        {formatarDataCurta(mov.getData())}
                        {mov.getObservacao() ? ` • ${mov.getObservacao()}` : ''}
                        {estornada ? ' • ESTORNADA' : ''}
                      </Text>
                    </View>

                    {!estornada && (
                      <TouchableOpacity
                        style={[
                          styles.botaoEstornarMov,
                          processando && styles.botaoDesabilitado,
                        ]}
                        disabled={processando}
                        onPress={() => handleEstornarMovimentacao(mov)}
                      >
                        <Text style={styles.textoBotaoEstornarMov}>ESTORNAR</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              }}
            />
          </View>
        </View>
      </Modal>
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
    gap: 4,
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
  barraFiltro: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  caixaBusca: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
    gap: 6,
  },
  inputBusca: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
  },
  chipZerados: {
    paddingHorizontal: 10,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipZeradosAtivo: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  textoChipZerados: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  textoChipZeradosAtivo: {
    color: colors.onPrimary,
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
  lista: {
    padding: 12,
    paddingBottom: 96,
  },
  cardCliente: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 1,
  },
  topoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  nomeCliente: {
    flex: 1,
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textTransform: 'uppercase',
  },
  acoesTopoCard: {
    flexDirection: 'row',
    gap: 6,
  },
  botaoMiniCard: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  textoBotaoMiniCard: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  botaoHistorico: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  textoBotaoHistorico: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  blocoDinheiro: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  labelDinheiro: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.success,
  },
  valorDinheiro: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.success,
  },
  blocoItens: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
  },
  labelSecaoItens: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  linhaItemCredito: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  infoItemCredito: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtdItemCredito: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.onPrimary,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  nomeItemCredito: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  botaoEntregar: {
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
  },
  textoBotaoEntregar: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  textoSemSaldo: {
    fontSize: 12,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  botaoFlutuanteMais: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
  },
  iconeMais: {
    color: colors.onPrimary,
    fontSize: 32,
    fontWeight: 'bold',
    marginTop: -2,
  },
  fundoModal: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  scrollModalView: {
    flex: 1,
  },
  scrollModal: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  caixaModal: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 5,
  },
  tituloModal: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 14,
  },
  abasContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  aba: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
  },
  abaAtiva: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  textoAba: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  textoAbaAtiva: {
    color: colors.onPrimary,
  },
  labelInput: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
    marginBottom: 12,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  chipsSugestao: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: -4,
    marginBottom: 12,
  },
  chipSugestao: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  textoChipSugestao: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  avisoSemProdutos: {
    fontSize: 13,
    color: colors.danger,
    marginBottom: 12,
  },
  listaProdutosH: {
    marginBottom: 12,
  },
  listaProdutosHConteudo: {
    gap: 8,
  },
  chipProduto: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  chipProdutoAtivo: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  textoChipProduto: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  textoChipProdutoAtivo: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
  painelQtd: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
  },
  labelQtd: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  controlesQtd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  botaoQtd: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoQtd: {
    color: colors.onPrimary,
    fontSize: 18,
    fontWeight: 'bold',
  },
  valorQtd: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.textPrimary,
    minWidth: 24,
    textAlign: 'center',
  },
  notaEstoque: {
    fontSize: 11,
    color: colors.textSecondary,
    marginBottom: 12,
    lineHeight: 16,
  },
  botoesModal: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 6,
  },
  botaoModal: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  botaoCancelar: {
    backgroundColor: colors.surfaceMuted,
  },
  textoBotaoCancelar: {
    color: colors.textPrimary,
    fontWeight: 'bold',
  },
  botaoSalvar: {
    backgroundColor: colors.primary,
  },
  textoBotaoSalvar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  fundoModalHistorico: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  caixaHistorico: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  cabecalhoHistorico: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
    marginBottom: 10,
  },
  infoCabecalhoHistorico: {
    flex: 1,
    marginRight: 10,
  },
  tituloHistorico: {
    fontSize: 17,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  subtituloHistorico: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  botaoFecharHistorico: {
    padding: 4,
  },
  textoFecharHistorico: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  textoSemMov: {
    textAlign: 'center',
    color: colors.textSecondary,
    marginTop: 24,
    fontSize: 14,
  },
  linhaMov: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
    gap: 10,
  },
  linhaMovEstornada: {
    opacity: 0.55,
  },
  infoMov: {
    flex: 1,
  },
  descMov: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  descMovEstornada: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  metaMov: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  botaoEstornarMov: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  textoBotaoEstornarMov: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.danger,
  },
});
