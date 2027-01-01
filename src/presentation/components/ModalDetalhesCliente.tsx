import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { Cliente } from '../../domain/entities/Cliente';
import {
  calcularValorAbatimentoSugerido,
  Credito,
  ResumoCreditoCliente,
} from '../../domain/entities/Credito';
import { ItemPedido } from '../../domain/entities/ItemPedido';
import { PagamentoParcial } from '../../domain/entities/PagamentoParcial';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import { normalizarChaveCliente } from '../../domain/utils/clienteChave';
import { formatarDataCurta } from '../../domain/utils/datas';
import {
  calcularMaximoUnidadesComExcedente,
  DestinoRestoFechamento,
  ModoExcedenteFechamento,
  OpcoesFechamentoComExcedente,
  simularFechamentoComExcedente,
} from '../../domain/utils/fechamentoConta';
import {
  arredondarMoeda,
  formatarMoeda,
  formatarValor,
  parsearDecimalSeguro,
} from '../../domain/utils/moeda';
import { colors } from '../../theme/colors';
import { ModalFormularioTeclado } from './ModalFormularioTeclado';

interface ModalDetalhesClienteProps {
  visivel: boolean;
  cliente: Cliente | null;
  resumoCredito?: ResumoCreditoCliente | null;
  produtosCardapio: Produto[];
  aoFecharModal: () => void;
  aoBuscarProduto: (termo: string) => void;
  aoAdicionarProduto: (pedidoId: number, produtoId: number, quantidade: number) => Promise<void>;
  aoAjustarQuantidadeItem: (pedidoId: number, itemId: number, delta: number) => Promise<void>;
  aoRegistrarPagamentoParcial: (pedidoId: number, valor: number) => Promise<void>;
  aoEstornarPagamentoParcial: (pagamentoId: number) => Promise<void>;
  aoEstornarRodadaPurrinha: (rodada: RodadaPurrinha) => Promise<void>;
  aoUsarCreditoDinheiro?: (pedidoId: number, creditoId: number, valor: number) => Promise<void>;
  aoResgatarCreditoItem?: (creditoId: number, pedidoId: number) => Promise<void>;
  aoConverterItemEmCredito?: (
    pedidoId: number,
    itemId: number,
    quantidade: number
  ) => Promise<void>;
  aoMarcarPagarDepois: (cliente: Cliente) => Promise<void>;
  aoDesmarcarPagarDepois: (cliente: Cliente) => Promise<void>;
  aoFinalizarConta: (cliente: Cliente) => void;
  aoFecharContaComExcedente?: (
    cliente: Cliente,
    opcoes: OpcoesFechamentoComExcedente
  ) => Promise<void>;
}

type ModoModal =
  | 'DETALHES'
  | 'ADICAO'
  | 'PARCIAL'
  | 'USAR_CREDITO'
  | 'GUARDAR_ITEM'
  | 'FECHAR_CONTA';

export const ModalDetalhesCliente: React.FC<ModalDetalhesClienteProps> = ({
  visivel,
  cliente,
  resumoCredito = null,
  produtosCardapio,
  aoFecharModal,
  aoBuscarProduto,
  aoAdicionarProduto,
  aoAjustarQuantidadeItem,
  aoRegistrarPagamentoParcial,
  aoEstornarPagamentoParcial,
  aoEstornarRodadaPurrinha,
  aoUsarCreditoDinheiro,
  aoResgatarCreditoItem,
  aoConverterItemEmCredito,
  aoMarcarPagarDepois,
  aoDesmarcarPagarDepois,
  aoFinalizarConta,
  aoFecharContaComExcedente,
}) => {
  const [modoModal, setModoModal] = useState<ModoModal>('DETALHES');
  const [termoBusca, setTermoBusca] = useState('');
  const [produtoSelecionado, setProdutoSelecionado] = useState<Produto | null>(null);
  const [quantidade, setQuantidade] = useState(1);
  const [valorParcialTexto, setValorParcialTexto] = useState('');
  const [valorCreditoTexto, setValorCreditoTexto] = useState('');
  const [itemParaGuardar, setItemParaGuardar] = useState<ItemPedido | null>(null);
  const [qtdParaGuardar, setQtdParaGuardar] = useState(1);
  const [valorRecebidoTexto, setValorRecebidoTexto] = useState('');
  const [modoExcedente, setModoExcedente] =
    useState<ModoExcedenteFechamento>('CREDITO_DINHEIRO');
  const [buscaProdutoCredito, setBuscaProdutoCredito] = useState('');
  const [produtoCreditoSelecionado, setProdutoCreditoSelecionado] = useState<Produto | null>(
    null
  );
  const [qtdCreditoItem, setQtdCreditoItem] = useState(1);
  const [destinoResto, setDestinoResto] = useState<DestinoRestoFechamento>('CREDITO_DINHEIRO');
  const [enviando, setEnviando] = useState(false);

  const scrollParcialRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollFechamentoRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const rolarScrollParaFim = (ref: React.RefObject<React.ComponentRef<typeof ScrollView> | null>) => {
    setTimeout(() => {
      ref.current?.scrollToEnd({ animated: true });
    }, 120);
  };

  useEffect(() => {
    if (
      visivel &&
      (modoModal === 'PARCIAL' || modoModal === 'USAR_CREDITO' || modoModal === 'GUARDAR_ITEM')
    ) {
      rolarScrollParaFim(scrollParcialRef);
    }
  }, [visivel, modoModal]);

  if (!cliente) return null;

  const pedido = cliente.getPedido();
  const itensConsumidos = pedido.getItens();
  const rodadasPendentes = pedido.getRodadasPurrinhaPendentes();
  const pagamentosParciais = pedido.getPagamentosParciais();

  const valorPurrinhaPendente = pedido.calcularTotalPurrinhaPendente();
  const totalBruto = cliente.getTotalBruto();
  const totalPagoParcial = cliente.getTotalPagoParcial();
  const saldoRestante = cliente.getSaldoRestante();
  const pendurado = cliente.isPendurado();
  const diasEmAtraso = cliente.getDiasEmAtraso();
  const emAtraso = diasEmAtraso >= 1;

  const textoEtiquetaCabecalho = pendurado
    ? emAtraso
      ? `⏰ PAGAR DEPOIS • ${diasEmAtraso} ${diasEmAtraso === 1 ? 'dia em atraso' : 'dias em atraso'}`
      : '⏳ PAGAR DEPOIS • Hoje'
    : emAtraso
      ? `⏰ ${diasEmAtraso} ${diasEmAtraso === 1 ? 'dia em atraso' : 'dias em atraso'}`
      : null;

  const handleDigitarBusca = (texto: string) => {
    setTermoBusca(texto);
    aoBuscarProduto(texto);
  };

  const handleConfirmarAdicao = async () => {
    if (!produtoSelecionado || enviando) return;

    setEnviando(true);
    try {
      await aoAdicionarProduto(pedido.getId(), produtoSelecionado.getId(), quantidade);
      setModoModal('DETALHES');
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

  const handleEstornarUltimaPurrinha = () => {
    if (enviando || rodadasPendentes.length === 0) return;
    const ultimaRodada = rodadasPendentes[0];
    const qtdDevolver = ultimaRodada.getEstoqueBaixado() ?? ultimaRodada.getQuantidade();
    const detalheEstoque =
      qtdDevolver > 0
        ? `e devolver ${qtdDevolver} ${qtdDevolver === 1 ? 'unidade' : 'unidades'} ao estoque?`
        : '(o estoque permanecerá inalterado)?';

    Alert.alert(
      'Estornar Rodada de Purrinha',
      `Cancelar a última derrota de "${cliente.getNome()}" (${ultimaRodada.getQuantidade()}x ${ultimaRodada.getProdutoNome()} — ${formatarMoeda(ultimaRodada.calcularValorAtual())}) ${detalheEstoque}`,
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

  const handleConfirmarPagamentoParcial = async () => {
    if (enviando) return;

    const valorNumerico = parsearDecimalSeguro(valorParcialTexto);
    if (Number.isNaN(valorNumerico) || valorNumerico <= 0) {
      Alert.alert('Atenção', 'Informe um valor válido maior que zero (ex: 20,00).');
      return;
    }

    if (valorNumerico > saldoRestante && aoFecharContaComExcedente) {
      setValorParcialTexto('');
      abrirFecharConta(formatarValor(valorNumerico));
      return;
    }

    if (valorNumerico >= saldoRestante) {
      Alert.alert(
        'Quitar Conta Completa',
        `O valor informado (${formatarMoeda(valorNumerico)}) cobre todo o saldo restante (${formatarMoeda(saldoRestante)}). Deseja finalizar e fechar a conta de "${cliente.getNome()}"?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Quitar e Fechar',
            onPress: () => {
              setValorParcialTexto('');
              setModoModal('DETALHES');
              aoFecharModal();
              aoFinalizarConta(cliente);
            },
          },
        ]
      );
      return;
    }

    setEnviando(true);
    try {
      await aoRegistrarPagamentoParcial(pedido.getId(), valorNumerico);
      setValorParcialTexto('');
      setModoModal('DETALHES');
    } finally {
      setEnviando(false);
    }
  };

  const handleEstornarPagamentoParcial = (pagamento: PagamentoParcial) => {
    if (enviando) return;

    Alert.alert(
      'Estornar Pagamento Parcial',
      `Estornar o abatimento de ${formatarMoeda(pagamento.getValor())} (${formatarDataCurta(pagamento.getData())})? O valor voltará para o saldo em aberto da comanda.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Estornar',
          style: 'destructive',
          onPress: async () => {
            setEnviando(true);
            try {
              await aoEstornarPagamentoParcial(pagamento.getId());
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  const handleConfirmarPagarDepois = () => {
    if (enviando || saldoRestante <= 0) return;

    Alert.alert(
      'Marcar como "Pagar Depois"',
      `Deixar a conta de "${cliente.getNome()}" pendurada com saldo de ${formatarMoeda(saldoRestante)}?\n\nO card exibirá a etiqueta "PAGAR DEPOIS" e contará os dias em atraso até quitar.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Marcar Pagar Depois',
          onPress: async () => {
            setEnviando(true);
            try {
              await aoMarcarPagarDepois(cliente);
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  const handleConfirmarDesmarcarPagarDepois = () => {
    if (enviando) return;

    Alert.alert(
      'Remover "Pagar Depois"',
      `Remover a etiqueta "PAGAR DEPOIS" da comanda de "${cliente.getNome()}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          onPress: async () => {
            setEnviando(true);
            try {
              await aoDesmarcarPagarDepois(cliente);
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  const valorParcialPreview = parsearDecimalSeguro(valorParcialTexto);
  const saldoAposParcial =
    !Number.isNaN(valorParcialPreview) && valorParcialPreview > 0
      ? arredondarMoeda(Math.max(0, saldoRestante - valorParcialPreview))
      : null;

  const saldoCreditoDinheiro = resumoCredito?.saldoDinheiro ?? 0;
  const creditoDinheiroObj = resumoCredito?.creditoDinheiro ?? null;
  const itensCreditoDisponiveis = (resumoCredito?.creditosItens ?? []).filter(
    (c) => c.getQuantidadeDisponivel() > 0
  );

  const valorCreditoPreview = parsearDecimalSeguro(valorCreditoTexto);
  const saldoComandaAposCredito =
    !Number.isNaN(valorCreditoPreview) && valorCreditoPreview > 0
      ? arredondarMoeda(Math.max(0, saldoRestante - valorCreditoPreview))
      : null;
  const saldoCreditoRestantePreview =
    !Number.isNaN(valorCreditoPreview) && valorCreditoPreview > 0
      ? arredondarMoeda(Math.max(0, saldoCreditoDinheiro - valorCreditoPreview))
      : null;

  const handleAbrirUsarCredito = () => {
    if (enviando || !creditoDinheiroObj || saldoCreditoDinheiro <= 0 || saldoRestante <= 0) return;
    const sugerido = calcularValorAbatimentoSugerido(saldoCreditoDinheiro, saldoRestante);
    setValorCreditoTexto(formatarValor(sugerido));
    setModoModal('USAR_CREDITO');
  };

  const handleConfirmarUsarCredito = async () => {
    if (enviando || !creditoDinheiroObj || !aoUsarCreditoDinheiro) return;
    const valorNum = parsearDecimalSeguro(valorCreditoTexto);
    if (Number.isNaN(valorNum) || valorNum <= 0) {
      Alert.alert('Atenção', 'Informe um valor válido maior que zero.');
      return;
    }
    if (valorNum > saldoCreditoDinheiro) {
      Alert.alert(
        'Atenção',
        `O valor informado ultrapassa o crédito disponível (${formatarMoeda(saldoCreditoDinheiro)}).`
      );
      return;
    }
    if (valorNum > saldoRestante) {
      Alert.alert(
        'Atenção',
        `O valor informado ultrapassa o saldo restante da comanda (${formatarMoeda(saldoRestante)}).`
      );
      return;
    }

    setEnviando(true);
    try {
      await aoUsarCreditoDinheiro(pedido.getId(), creditoDinheiroObj.getId(), valorNum);
      setValorCreditoTexto('');
      setModoModal('DETALHES');
    } finally {
      setEnviando(false);
    }
  };

  const handleConfirmarResgatarItemCredito = (creditoItem: Credito) => {
    if (enviando || !aoResgatarCreditoItem) return;

    Alert.alert(
      'Resgatar Item de Crédito',
      `Entregar 1x ${creditoItem.getProdutoNome()} do crédito de "${cliente.getNome()}"?\n\nNão soma na comanda e baixa 1 unidade da geladeira.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Entregar (-1)',
          onPress: async () => {
            setEnviando(true);
            try {
              await aoResgatarCreditoItem(creditoItem.getId(), pedido.getId());
            } finally {
              setEnviando(false);
            }
          },
        },
      ]
    );
  };

  const handleAbrirGuardarItem = (item: ItemPedido) => {
    if (enviando || !aoConverterItemEmCredito) return;
    setItemParaGuardar(item);
    setQtdParaGuardar(item.getQuantidade() > 1 ? item.getQuantidade() - 1 : 1);
    setModoModal('GUARDAR_ITEM');
  };

  const handleConfirmarGuardarItem = async () => {
    if (enviando || !itemParaGuardar || !aoConverterItemEmCredito) return;
    setEnviando(true);
    try {
      await aoConverterItemEmCredito(pedido.getId(), itemParaGuardar.getId(), qtdParaGuardar);
      setItemParaGuardar(null);
      setQtdParaGuardar(1);
      setModoModal('DETALHES');
    } finally {
      setEnviando(false);
    }
  };

  const abrirFecharConta = (valorInicialTexto?: string) => {
    aoBuscarProduto('');
    setValorRecebidoTexto(valorInicialTexto ?? formatarValor(saldoRestante));
    setModoExcedente('CREDITO_DINHEIRO');
    setBuscaProdutoCredito('');
    setProdutoCreditoSelecionado(null);
    setQtdCreditoItem(1);
    setDestinoResto('CREDITO_DINHEIRO');
    setModoModal('FECHAR_CONTA');
  };

  const valorRecebidoNumero = parsearDecimalSeguro(valorRecebidoTexto);
  const excedentePreview =
    !Number.isNaN(valorRecebidoNumero) && valorRecebidoNumero > saldoRestante
      ? arredondarMoeda(valorRecebidoNumero - saldoRestante)
      : 0;

  const produtoCreditoAtual = produtoCreditoSelecionado
    ? (produtosCardapio.find((p) => p.getId() === produtoCreditoSelecionado.getId()) ??
      produtoCreditoSelecionado)
    : null;

  const maxUnidadesCreditoAtual =
    produtoCreditoAtual && excedentePreview > 0
      ? calcularMaximoUnidadesComExcedente(produtoCreditoAtual, excedentePreview)
      : 0;

  const qtdCreditoEfetiva =
    maxUnidadesCreditoAtual > 0 ? Math.min(Math.max(1, qtdCreditoItem), maxUnidadesCreditoAtual) : 0;

  const simulacaoFechamento = simularFechamentoComExcedente({
    saldoRestante,
    valorRecebido: valorRecebidoNumero,
    modoExcedente: excedentePreview > 0 ? modoExcedente : 'NENHUM',
    produto: produtoCreditoAtual,
    quantidadeItem: qtdCreditoEfetiva,
    destinoResto,
  });

  const produtosFiltradosParaCredito = produtosCardapio.filter((p) => {
    const filtro = normalizarChaveCliente(buscaProdutoCredito);
    if (!filtro) return true;
    return normalizarChaveCliente(p.getNome()).includes(filtro);
  });

  const handleSelecionarProdutoCredito = (prod: Produto) => {
    setProdutoCreditoSelecionado(prod);
    const maxQtd = calcularMaximoUnidadesComExcedente(prod, excedentePreview);
    setQtdCreditoItem(Math.max(1, maxQtd));
  };

  const handleConfirmarFechamento = async () => {
    if (enviando) return;
    if (!simulacaoFechamento.valido) {
      Alert.alert(
        'Atenção',
        simulacaoFechamento.erroValidacao ?? 'Verifique os dados do fechamento.'
      );
      return;
    }

    if (!aoFecharContaComExcedente) {
      aoFecharModal();
      aoFinalizarConta(cliente);
      return;
    }

    const opcoes: OpcoesFechamentoComExcedente =
      simulacaoFechamento.excedente <= 0
        ? {
            valorRecebido: simulacaoFechamento.valorRecebido,
            modoExcedente: 'NENHUM',
          }
        : modoExcedente === 'CREDITO_ITEM'
          ? {
              valorRecebido: simulacaoFechamento.valorRecebido,
              modoExcedente: 'CREDITO_ITEM',
              produtoId: produtoCreditoAtual?.getId() ?? null,
              quantidadeItem: qtdCreditoEfetiva,
              destinoResto: simulacaoFechamento.resto > 0 ? destinoResto : 'TROCO_FISICO',
            }
          : {
              valorRecebido: simulacaoFechamento.valorRecebido,
              modoExcedente,
            };

    setEnviando(true);
    try {
      await aoFecharContaComExcedente(cliente, opcoes);
      setModoModal('DETALHES');
      aoFecharModal();
    } finally {
      setEnviando(false);
    }
  };

  const modoCompacto =
    modoModal === 'PARCIAL' || modoModal === 'USAR_CREDITO' || modoModal === 'GUARDAR_ITEM';

  return (
    <ModalFormularioTeclado
      visivel={visivel}
      variante="inferior"
      cheio={!modoCompacto}
      margemTopoFechado={modoModal === 'DETALHES' ? 44 : 20}
      aoSolicitarFechar={() => {
        if (!enviando) aoFecharModal();
      }}
    >
      <View style={styles.cabecalho}>
            <View style={styles.cabecalhoInfo}>
              <Text style={styles.tituloCliente} numberOfLines={1}>
                {cliente.getNome()}
              </Text>
              {textoEtiquetaCabecalho && (
                <View
                  style={[
                    styles.badgeAtrasoModal,
                    !emAtraso && styles.badgePenduradoHojeModal,
                  ]}
                >
                  <Text
                    style={[
                      styles.textoBadgeAtrasoModal,
                      !emAtraso && styles.textoBadgePenduradoHojeModal,
                    ]}
                  >
                    {textoEtiquetaCabecalho}
                  </Text>
                </View>
              )}
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!enviando) aoFecharModal();
              }}
              style={styles.botaoFecharModal}
            >
              <Text style={styles.textoBotaoFecharModal}>✕</Text>
            </TouchableOpacity>
          </View>

          {modoModal === 'DETALHES' && (
            <View style={styles.conteudo}>
              <ScrollView
                style={styles.scrollDetalhes}
                contentContainerStyle={styles.scrollDetalhesConteudo}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.subtituloSecao}>Itens Consumidos</Text>

                {itensConsumidos.length === 0 ? (
                  <View style={styles.estadoVazio}>
                    <Text style={styles.textoVazio}>
                      {rodadasPendentes.length > 0
                        ? 'Nenhum consumo avulso adicionado.'
                        : 'Nenhum item adicionado ainda.'}
                    </Text>
                  </View>
                ) : (
                  itensConsumidos.map((item) => {
                    const prod = item.getProduto();
                    const promoAplicada =
                      prod.temPromocaoAtiva() && item.getQuantidade() >= prod.getQtdPromocao();

                    return (
                      <View
                        key={String(item.getId() || prod.getId())}
                        style={styles.linhaItem}
                      >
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
                            {aoConverterItemEmCredito && (
                              <TouchableOpacity
                                style={[
                                  styles.botaoGuardarItem,
                                  enviando && styles.botaoDesabilitado,
                                ]}
                                disabled={enviando}
                                onPress={() => handleAbrirGuardarItem(item)}
                              >
                                <Text style={styles.textoBotaoGuardarItem}>GUARDAR</Text>
                              </TouchableOpacity>
                            )}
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
                  })
                )}

                {rodadasPendentes.length > 0 && (
                  <View style={styles.blocoPurrinha}>
                    <View style={styles.cabecalhoPurrinha}>
                      <View style={styles.infoPurrinha}>
                        <Text style={styles.tituloPurrinha}>🎲 PURRINHA NA COMANDA</Text>
                        <Text style={styles.detalhePurrinha}>
                          {rodadasPendentes.length}{' '}
                          {rodadasPendentes.length === 1
                            ? 'combo somado na conta'
                            : 'combos somados na conta'}
                        </Text>
                      </View>
                      <Text style={styles.valorPurrinhaResumo}>
                        {formatarMoeda(valorPurrinhaPendente)}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.botaoEstornarPurrinha,
                        enviando && styles.botaoDesabilitado,
                      ]}
                      disabled={enviando}
                      onPress={handleEstornarUltimaPurrinha}
                    >
                      <Text style={styles.textoBotaoEstornarPurrinha}>
                        DESFAZER ÚLTIMA (-1)
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {resumoCredito && resumoCredito.temSaldoAtivo && (
                  <View style={styles.blocoCreditosModal}>
                    <Text style={styles.tituloCreditosModal}>💳 CRÉDITOS DISPONÍVEIS</Text>

                    {saldoCreditoDinheiro > 0 && (
                      <View style={styles.linhaCreditoModal}>
                        <Text style={styles.textoCreditoModal}>
                          Dinheiro: {formatarMoeda(saldoCreditoDinheiro)}
                        </Text>
                        {aoUsarCreditoDinheiro && saldoRestante > 0 && (
                          <TouchableOpacity
                            style={[
                              styles.botaoUsarCreditoMini,
                              enviando && styles.botaoDesabilitado,
                            ]}
                            disabled={enviando}
                            onPress={handleAbrirUsarCredito}
                          >
                            <Text style={styles.textoBotaoUsarCreditoMini}>USAR CRÉDITO</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}

                    {itensCreditoDisponiveis.map((creditoItem) => (
                      <View key={String(creditoItem.getId())} style={styles.linhaCreditoModal}>
                        <Text style={styles.textoCreditoModal} numberOfLines={1}>
                          {creditoItem.getQuantidadeDisponivel()}x {creditoItem.getProdutoNome()}
                        </Text>
                        {aoResgatarCreditoItem && (
                          <TouchableOpacity
                            style={[
                              styles.botaoResgatarCreditoMini,
                              enviando && styles.botaoDesabilitado,
                            ]}
                            disabled={enviando}
                            onPress={() => handleConfirmarResgatarItemCredito(creditoItem)}
                          >
                            <Text style={styles.textoBotaoResgatarCreditoMini}>RESGATAR (-1)</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}
                  </View>
                )}

                {pagamentosParciais.length > 0 && (
                  <View style={styles.blocoParciais}>
                    <View style={styles.cabecalhoParciais}>
                      <Text style={styles.tituloParciais}>💵 PAGAMENTOS PARCIAIS</Text>
                      <Text style={styles.totalParciais}>
                        - {formatarMoeda(totalPagoParcial)}
                      </Text>
                    </View>

                    {pagamentosParciais.map((pag) => (
                      <View key={String(pag.getId())} style={styles.linhaParcial}>
                        <Text style={styles.textoLinhaParcial}>
                          {formatarMoeda(pag.getValor())} • {formatarDataCurta(pag.getData())}
                        </Text>
                        <TouchableOpacity
                          style={[
                            styles.botaoEstornarParcial,
                            enviando && styles.botaoDesabilitado,
                          ]}
                          disabled={enviando}
                          onPress={() => handleEstornarPagamentoParcial(pag)}
                          accessibilityLabel={`Estornar pagamento de ${formatarMoeda(pag.getValor())}`}
                        >
                          <Text style={styles.textoBotaoEstornarParcial}>✕</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>

              <View style={styles.rodapeComanda}>
                {totalPagoParcial > 0 && (
                  <View style={styles.resumoFinanceiroExtra}>
                    <Text style={styles.textoResumoBruto}>
                      Consumo: {formatarMoeda(totalBruto)}
                    </Text>
                    <Text style={styles.textoResumoPago}>
                      Já pago: - {formatarMoeda(totalPagoParcial)}
                    </Text>
                  </View>
                )}

                <View style={styles.linhaTotal}>
                  <Text style={styles.labelTotal}>
                    {totalPagoParcial > 0 ? 'RESTANTE A PAGAR:' : 'TOTAL A PAGAR:'}
                  </Text>
                  <Text style={styles.valorTotal}>{formatarMoeda(saldoRestante)}</Text>
                </View>

                {pendurado ? (
                  <TouchableOpacity
                    style={[
                      styles.botaoDesmarcarPagarDepois,
                      enviando && styles.botaoDesabilitado,
                    ]}
                    disabled={enviando}
                    onPress={handleConfirmarDesmarcarPagarDepois}
                  >
                    <Text style={styles.textoBotaoDesmarcarPagarDepois}>
                      ✕ REMOVER &quot;PAGAR DEPOIS&quot;
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.botaoPagarDepois,
                      (enviando || saldoRestante <= 0) && styles.botaoDesabilitado,
                    ]}
                    disabled={enviando || saldoRestante <= 0}
                    onPress={handleConfirmarPagarDepois}
                  >
                    <Text style={styles.textoBotaoPagarDepois}>⏳ PAGAR DEPOIS</Text>
                  </TouchableOpacity>
                )}

                <View style={styles.botoesAcao}>
                  <TouchableOpacity
                    style={[styles.botao, styles.botaoAdicionarProduto]}
                    disabled={enviando}
                    onPress={() => {
                      aoBuscarProduto('');
                      setModoModal('ADICAO');
                    }}
                  >
                    <Text style={styles.textoBotaoAdicionar}>+ PRODUTO</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.botao,
                      styles.botaoParcial,
                      (enviando || saldoRestante <= 0) && styles.botaoDesabilitado,
                    ]}
                    disabled={enviando || saldoRestante <= 0}
                    onPress={() => {
                      setValorParcialTexto('');
                      setModoModal('PARCIAL');
                    }}
                  >
                    <Text style={styles.textoBotaoParcial}>$ PARCIAL</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.botao, styles.botaoFinalizarConta]}
                    disabled={enviando}
                    onPress={() => {
                      if (aoFecharContaComExcedente) {
                        abrirFecharConta();
                      } else {
                        aoFecharModal();
                        aoFinalizarConta(cliente);
                      }
                    }}
                  >
                    <Text style={styles.textoBotaoFinalizar}>✓ PAGO</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {modoModal === 'FECHAR_CONTA' && (
            <View style={styles.conteudo}>
              <ScrollView
                ref={scrollFechamentoRef}
                style={styles.scrollDetalhes}
                contentContainerStyle={styles.scrollFechamento}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.subtituloSecao}>Fechar Conta</Text>

                <View style={styles.cardSaldoAtual}>
                  <Text style={styles.labelSaldoAtual}>Saldo restante da comanda</Text>
                  <Text style={styles.valorSaldoAtual}>{formatarMoeda(saldoRestante)}</Text>
                </View>

                <View style={styles.linhaLabelFechamento}>
                  <Text style={styles.labelInputParcial}>Valor recebido agora (R$)</Text>
                  {valorRecebidoTexto !== formatarValor(saldoRestante) && (
                    <TouchableOpacity
                      style={styles.chipValorExato}
                      disabled={enviando}
                      onPress={() => setValorRecebidoTexto(formatarValor(saldoRestante))}
                    >
                      <Text style={styles.textoChipValorExato}>Valor exato</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TextInput
                  style={styles.inputFecharConta}
                  placeholder={formatarValor(saldoRestante)}
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                  value={valorRecebidoTexto}
                  onChangeText={setValorRecebidoTexto}
                  autoFocus={true}
                  returnKeyType="done"
                />

                {!Number.isNaN(valorRecebidoNumero) && valorRecebidoNumero < saldoRestante && (
                  <View style={styles.caixaAvisoMenor}>
                    <Text style={styles.textoAvisoMenor}>
                      Valor menor que o saldo restante ({formatarMoeda(saldoRestante)}).
                    </Text>
                    {valorRecebidoNumero > 0 && (
                      <TouchableOpacity
                        style={styles.botaoIrParaParcial}
                        disabled={enviando}
                        onPress={() => {
                          setValorParcialTexto(formatarValor(valorRecebidoNumero));
                          setModoModal('PARCIAL');
                        }}
                      >
                        <Text style={styles.textoBotaoIrParaParcial}>
                          REGISTRAR COMO PAGAMENTO PARCIAL
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {!Number.isNaN(valorRecebidoNumero) &&
                  valorRecebidoNumero >= saldoRestante &&
                  excedentePreview === 0 && (
                    <View style={styles.caixaPagamentoExato}>
                      <Text style={styles.textoPagamentoExato}>
                        ✓ Pagamento exato — a comanda será fechada sem troco ou crédito.
                      </Text>
                    </View>
                  )}

                {excedentePreview > 0 && (
                  <View style={styles.blocoExcedente}>
                    <View style={styles.cabecalhoExcedente}>
                      <Text style={styles.labelExcedente}>EXCEDENTE / TROCO</Text>
                      <Text style={styles.valorExcedente}>
                        {formatarMoeda(excedentePreview)}
                      </Text>
                    </View>

                    <Text style={styles.labelEscolhaExcedente}>O que fazer com este valor?</Text>

                    <View style={styles.listaOpcoesExcedente}>
                      <TouchableOpacity
                        style={[
                          styles.opcaoExcedente,
                          modoExcedente === 'CREDITO_DINHEIRO' && styles.opcaoExcedenteAtiva,
                        ]}
                        disabled={enviando}
                        onPress={() => setModoExcedente('CREDITO_DINHEIRO')}
                      >
                        <Text
                          style={[
                            styles.textoOpcaoExcedente,
                            modoExcedente === 'CREDITO_DINHEIRO' &&
                              styles.textoOpcaoExcedenteAtiva,
                          ]}
                        >
                          💵 Crédito em dinheiro
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.opcaoExcedente,
                          modoExcedente === 'CREDITO_ITEM' && styles.opcaoExcedenteAtiva,
                        ]}
                        disabled={enviando}
                        onPress={() => setModoExcedente('CREDITO_ITEM')}
                      >
                        <Text
                          style={[
                            styles.textoOpcaoExcedente,
                            modoExcedente === 'CREDITO_ITEM' && styles.textoOpcaoExcedenteAtiva,
                          ]}
                        >
                          🍺 Crédito em item
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.opcaoExcedente,
                          modoExcedente === 'TROCO_FISICO' && styles.opcaoExcedenteAtiva,
                        ]}
                        disabled={enviando}
                        onPress={() => setModoExcedente('TROCO_FISICO')}
                      >
                        <Text
                          style={[
                            styles.textoOpcaoExcedente,
                            modoExcedente === 'TROCO_FISICO' && styles.textoOpcaoExcedenteAtiva,
                          ]}
                        >
                          🤝 Devolver troco na hora (sem crédito)
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {modoExcedente === 'CREDITO_DINHEIRO' && (
                      <View style={styles.caixaResumoExcedente}>
                        <Text style={styles.textoResumoExcedente}>
                          {formatarMoeda(excedentePreview)} serão adicionados ao crédito em
                          dinheiro de {cliente.getNome()}.
                        </Text>
                      </View>
                    )}

                    {modoExcedente === 'TROCO_FISICO' && (
                      <View style={styles.caixaResumoExcedenteNeutro}>
                        <Text style={styles.textoResumoExcedenteNeutro}>
                          Devolver {formatarMoeda(excedentePreview)} em espécie ao cliente agora.
                          Nenhum crédito será salvo.
                        </Text>
                      </View>
                    )}

                    {modoExcedente === 'CREDITO_ITEM' && (
                      <View style={styles.secaoCreditoItem}>
                        <TextInput
                          style={styles.inputBuscaProdutoCredito}
                          placeholder="Filtrar produto do cardápio..."
                          placeholderTextColor={colors.textSecondary}
                          value={buscaProdutoCredito}
                          onChangeText={setBuscaProdutoCredito}
                          onFocus={() => rolarScrollParaFim(scrollFechamentoRef)}
                        />

                        {produtosFiltradosParaCredito.length === 0 ? (
                          <Text style={styles.textoVazioPequeno}>
                            Nenhum produto encontrado no cardápio.
                          </Text>
                        ) : (
                          <View style={styles.listaProdutosCredito}>
                            {produtosFiltradosParaCredito.map((prod) => {
                              const selecionado = produtoCreditoAtual?.getId() === prod.getId();
                              const maxQtd = calcularMaximoUnidadesComExcedente(
                                prod,
                                excedentePreview
                              );

                              return (
                                <TouchableOpacity
                                  key={String(prod.getId())}
                                  style={[
                                    styles.itemProdutoCredito,
                                    selecionado && styles.itemProdutoCreditoSelecionado,
                                    maxQtd <= 0 && styles.itemProdutoCreditoInsuficiente,
                                  ]}
                                  disabled={enviando}
                                  onPress={() => handleSelecionarProdutoCredito(prod)}
                                >
                                  <View style={styles.infoProdutoCredito}>
                                    <Text style={styles.nomeProdutoCredito}>{prod.getNome()}</Text>
                                    <Text style={styles.precoProdutoCredito}>
                                      {formatarMoeda(prod.getPreco())}
                                      {prod.temPromocaoAtiva()
                                        ? ` • Promo ${prod.getQtdPromocao()} por ${formatarMoeda(prod.getPrecoPromocao())}`
                                        : ''}
                                    </Text>
                                  </View>
                                  <Text
                                    style={[
                                      styles.badgeMaxUnidades,
                                      maxQtd <= 0 && styles.badgeMaxUnidadesZero,
                                    ]}
                                  >
                                    {maxQtd > 0 ? `até ${maxQtd} un.` : 'insuficiente'}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}

                        {produtoCreditoAtual && maxUnidadesCreditoAtual > 0 && (
                          <View style={styles.blocoAjusteItemCredito}>
                            <View style={styles.painelQuantidade}>
                              <Text style={styles.labelQuantidade}>
                                {produtoCreditoAtual.getNome()} (máx. {maxUnidadesCreditoAtual}):
                              </Text>
                              <View style={styles.controlesQuantidade}>
                                <TouchableOpacity
                                  style={[
                                    styles.botaoQtd,
                                    qtdCreditoEfetiva <= 1 && styles.botaoDesabilitado,
                                  ]}
                                  disabled={enviando || qtdCreditoEfetiva <= 1}
                                  onPress={() => setQtdCreditoItem(Math.max(1, qtdCreditoEfetiva - 1))}
                                >
                                  <Text style={styles.textoBotaoQtd}>-</Text>
                                </TouchableOpacity>
                                <Text style={styles.valorQuantidade}>{qtdCreditoEfetiva}</Text>
                                <TouchableOpacity
                                  style={[
                                    styles.botaoQtd,
                                    qtdCreditoEfetiva >= maxUnidadesCreditoAtual &&
                                      styles.botaoDesabilitado,
                                  ]}
                                  disabled={
                                    enviando || qtdCreditoEfetiva >= maxUnidadesCreditoAtual
                                  }
                                  onPress={() =>
                                    setQtdCreditoItem(
                                      Math.min(maxUnidadesCreditoAtual, qtdCreditoEfetiva + 1)
                                    )
                                  }
                                >
                                  <Text style={styles.textoBotaoQtd}>+</Text>
                                </TouchableOpacity>
                              </View>
                            </View>

                            <View style={styles.caixaResumoExcedente}>
                              <Text style={styles.textoResumoExcedente}>
                                {qtdCreditoEfetiva}x {produtoCreditoAtual.getNome()} ={' '}
                                {formatarMoeda(simulacaoFechamento.valorConvertidoEmItens)}
                              </Text>
                              <Text style={styles.textoNotaEstoqueCredito}>
                                O estoque da geladeira não baixa agora (só no resgate futuro).
                              </Text>
                            </View>

                            {simulacaoFechamento.resto > 0 && (
                              <View style={styles.blocoRestoFechamento}>
                                <Text style={styles.tituloRestoFechamento}>
                                  Sobram {formatarMoeda(simulacaoFechamento.resto)} de resto. Como
                                  tratar?
                                </Text>
                                <View style={styles.linhaOpcoesResto}>
                                  <TouchableOpacity
                                    style={[
                                      styles.opcaoResto,
                                      destinoResto === 'CREDITO_DINHEIRO' &&
                                        styles.opcaoRestoAtiva,
                                    ]}
                                    disabled={enviando}
                                    onPress={() => setDestinoResto('CREDITO_DINHEIRO')}
                                  >
                                    <Text
                                      style={[
                                        styles.textoOpcaoResto,
                                        destinoResto === 'CREDITO_DINHEIRO' &&
                                          styles.textoOpcaoRestoAtiva,
                                      ]}
                                    >
                                      💵 Crédito em dinheiro
                                    </Text>
                                  </TouchableOpacity>

                                  <TouchableOpacity
                                    style={[
                                      styles.opcaoResto,
                                      destinoResto === 'TROCO_FISICO' && styles.opcaoRestoAtiva,
                                    ]}
                                    disabled={enviando}
                                    onPress={() => setDestinoResto('TROCO_FISICO')}
                                  >
                                    <Text
                                      style={[
                                        styles.textoOpcaoResto,
                                        destinoResto === 'TROCO_FISICO' &&
                                          styles.textoOpcaoRestoAtiva,
                                      ]}
                                    >
                                      🤝 Troco físico
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              </View>
                            )}
                          </View>
                        )}

                        {produtoCreditoAtual && maxUnidadesCreditoAtual <= 0 && (
                          <View style={styles.caixaAvisoMenor}>
                            <Text style={styles.textoAvisoMenor}>
                              {simulacaoFechamento.erroValidacao}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>

              <View style={styles.botoesAcao}>
                <TouchableOpacity
                  style={[styles.botao, styles.botaoVoltar]}
                  disabled={enviando}
                  onPress={() => setModoModal('DETALHES')}
                >
                  <Text style={styles.textoBotaoVoltar}>VOLTAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botao,
                    styles.botaoFinalizarConta,
                    (enviando || !simulacaoFechamento.valido) && styles.botaoDesabilitado,
                  ]}
                  disabled={enviando || !simulacaoFechamento.valido}
                  onPress={() => {
                    void handleConfirmarFechamento();
                  }}
                >
                  <Text style={styles.textoBotaoFinalizar}>
                    {enviando ? 'FECHANDO...' : 'CONFIRMAR FECHAMENTO'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {modoModal === 'PARCIAL' && (
            <View style={styles.conteudoParcial}>
              <ScrollView
                ref={scrollParcialRef}
                style={styles.scrollParcialView}
                contentContainerStyle={styles.scrollParcial}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.subtituloSecao}>Registrar Pagamento Parcial</Text>
                <View style={styles.cardSaldoAtual}>
                  <Text style={styles.labelSaldoAtual}>Saldo restante atual</Text>
                  <Text style={styles.valorSaldoAtual}>{formatarMoeda(saldoRestante)}</Text>
                </View>

                <Text style={styles.labelInputParcial}>Valor recebido agora (R$)</Text>
                <TextInput
                  style={styles.inputParcial}
                  placeholder="Ex: 20,00"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                  value={valorParcialTexto}
                  onChangeText={setValorParcialTexto}
                  autoFocus={true}
                  onFocus={() => rolarScrollParaFim(scrollParcialRef)}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleConfirmarPagamentoParcial();
                  }}
                />

                {saldoAposParcial !== null && (
                  <Text style={styles.textoPreviewRestante}>
                    {valorParcialPreview >= saldoRestante
                      ? 'Este valor quita totalmente a conta.'
                      : `Ficará restando: ${formatarMoeda(saldoAposParcial)}`}
                  </Text>
                )}
              </ScrollView>

              <View style={styles.botoesAcao}>
                <TouchableOpacity
                  style={[styles.botao, styles.botaoVoltar]}
                  disabled={enviando}
                  onPress={() => {
                    setValorParcialTexto('');
                    setModoModal('DETALHES');
                  }}
                >
                  <Text style={styles.textoBotaoVoltar}>VOLTAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botao,
                    styles.botaoConfirmarParcial,
                    enviando && styles.botaoDesabilitado,
                  ]}
                  disabled={enviando}
                  onPress={() => {
                    void handleConfirmarPagamentoParcial();
                  }}
                >
                  <Text style={styles.textoBotaoConfirmarParcial}>
                    {enviando ? 'SALVANDO...' : 'CONFIRMAR'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {modoModal === 'USAR_CREDITO' && (
            <View style={styles.conteudoParcial}>
              <ScrollView
                ref={scrollParcialRef}
                style={styles.scrollParcialView}
                contentContainerStyle={styles.scrollParcial}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.subtituloSecao}>Abater com Crédito em Dinheiro</Text>
                <View style={styles.resumoDuploCredito}>
                  <View style={styles.cardResumoMini}>
                    <Text style={styles.labelSaldoAtual}>Crédito disponível</Text>
                    <Text style={styles.valorCreditoDisponivel}>
                      {formatarMoeda(saldoCreditoDinheiro)}
                    </Text>
                  </View>
                  <View style={styles.cardResumoMini}>
                    <Text style={styles.labelSaldoAtual}>Saldo da comanda</Text>
                    <Text style={styles.valorSaldoMini}>{formatarMoeda(saldoRestante)}</Text>
                  </View>
                </View>

                <Text style={styles.labelInputParcial}>Valor a abater do crédito (R$)</Text>
                <TextInput
                  style={styles.inputCredito}
                  placeholder="Ex: 30,00"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                  value={valorCreditoTexto}
                  onChangeText={setValorCreditoTexto}
                  autoFocus={true}
                  onFocus={() => rolarScrollParaFim(scrollParcialRef)}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleConfirmarUsarCredito();
                  }}
                />

                {saldoComandaAposCredito !== null && saldoCreditoRestantePreview !== null && (
                  <View style={styles.caixaPreviewCredito}>
                    <Text style={styles.textoPreviewCredito}>
                      Restante na comanda: {formatarMoeda(saldoComandaAposCredito)}
                    </Text>
                    <Text style={styles.textoPreviewCredito}>
                      Saldo que sobra no crédito: {formatarMoeda(saldoCreditoRestantePreview)}
                    </Text>
                  </View>
                )}
              </ScrollView>

              <View style={styles.botoesAcao}>
                <TouchableOpacity
                  style={[styles.botao, styles.botaoVoltar]}
                  disabled={enviando}
                  onPress={() => {
                    setValorCreditoTexto('');
                    setModoModal('DETALHES');
                  }}
                >
                  <Text style={styles.textoBotaoVoltar}>VOLTAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botao,
                    styles.botaoFinalizarConta,
                    enviando && styles.botaoDesabilitado,
                  ]}
                  disabled={enviando}
                  onPress={() => {
                    void handleConfirmarUsarCredito();
                  }}
                >
                  <Text style={styles.textoBotaoFinalizar}>
                    {enviando ? 'ABATENDO...' : 'ABATER CRÉDITO'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {modoModal === 'GUARDAR_ITEM' && itemParaGuardar && (
            <View style={styles.conteudoParcial}>
              <ScrollView
                ref={scrollParcialRef}
                style={styles.scrollParcialView}
                contentContainerStyle={styles.scrollParcial}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.subtituloSecao}>Deixar Unidades como Crédito</Text>
                <View style={styles.cardSaldoAtual}>
                  <Text style={styles.labelSaldoAtual}>Item na comanda</Text>
                  <Text style={styles.nomeItemGuardar}>
                    {itemParaGuardar.getQuantidade()}x {itemParaGuardar.getProduto().getNome()}
                  </Text>
                </View>

                <View style={styles.painelQuantidade}>
                  <Text style={styles.labelQuantidade}>Unidades p/ guardar:</Text>
                  <View style={styles.controlesQuantidade}>
                    <TouchableOpacity
                      style={styles.botaoQtd}
                      disabled={enviando}
                      onPress={() => setQtdParaGuardar((q) => Math.max(1, q - 1))}
                    >
                      <Text style={styles.textoBotaoQtd}>-</Text>
                    </TouchableOpacity>
                    <Text style={styles.valorQuantidade}>{qtdParaGuardar}</Text>
                    <TouchableOpacity
                      style={styles.botaoQtd}
                      disabled={enviando}
                      onPress={() =>
                        setQtdParaGuardar((q) => Math.min(itemParaGuardar.getQuantidade(), q + 1))
                      }
                    >
                      <Text style={styles.textoBotaoQtd}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.textoExplicacaoGuardar}>
                  O valor da comanda (incluindo promoção) continua cobrado normalmente. As{' '}
                  {qtdParaGuardar} {qtdParaGuardar === 1 ? 'unidade volta' : 'unidades voltam'} para
                  o estoque da geladeira e ficam guardadas como crédito de {cliente.getNome()} para
                  resgate futuro.
                </Text>
              </ScrollView>

              <View style={styles.botoesAcao}>
                <TouchableOpacity
                  style={[styles.botao, styles.botaoVoltar]}
                  disabled={enviando}
                  onPress={() => {
                    setItemParaGuardar(null);
                    setModoModal('DETALHES');
                  }}
                >
                  <Text style={styles.textoBotaoVoltar}>VOLTAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botao,
                    styles.botaoConfirmarAdicao,
                    enviando && styles.botaoDesabilitado,
                  ]}
                  disabled={enviando}
                  onPress={() => {
                    void handleConfirmarGuardarItem();
                  }}
                >
                  <Text style={styles.textoBotaoConfirmar}>
                    {enviando ? 'GUARDANDO...' : 'GUARDAR CRÉDITO'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {modoModal === 'ADICAO' && (
            <View style={styles.conteudo}>
              <View style={styles.barraPesquisaContainer}>
                <Text style={styles.iconeLupa}>🔍</Text>
                <TextInput
                  style={styles.inputPesquisa}
                  placeholder="Digite o nome do produto..."
                  placeholderTextColor={colors.textSecondary}
                  value={termoBusca}
                  onChangeText={handleDigitarBusca}
                  autoFocus={true}
                />
              </View>

              <FlatList
                style={styles.listaBusca}
                data={produtosCardapio}
                keyExtractor={(prod) => String(prod.getId())}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                ListEmptyComponent={
                  <Text style={styles.textoVazio}>Nenhum produto encontrado.</Text>
                }
                renderItem={({ item: prod }) => {
                  const selecionado = produtoSelecionado?.getId() === prod.getId();
                  const estoque = prod.getQuantidadeEstoque();
                  const semEstoque = estoque === 0;
                  const precisaRepor = prod.precisaReposicao();
                  const estoqueBaixo =
                    !semEstoque &&
                    (prod.temEstoqueMinimoConfigurado() ? precisaRepor : estoque <= 5);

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
                        <Text style={styles.precoProdutoBusca}>
                          {formatarMoeda(prod.getPreco())}
                          {prod.temPromocaoAtiva()
                            ? `  •  Promo: ${prod.getQtdPromocao()} por ${formatarMoeda(prod.getPrecoPromocao())}`
                            : ''}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.badgeEstoqueGrande,
                          semEstoque
                            ? styles.badgeEstoqueZero
                            : estoqueBaixo
                              ? styles.badgeEstoqueBaixo
                              : styles.badgeEstoqueOk,
                        ]}
                      >
                        <Text
                          style={[
                            styles.numeroEstoqueGrande,
                            semEstoque
                              ? styles.textoEstoqueZero
                              : estoqueBaixo
                                ? styles.textoEstoqueBaixo
                                : styles.textoEstoqueOk,
                          ]}
                        >
                          {estoque}
                        </Text>
                        <Text
                          style={[
                            styles.labelEstoqueGrande,
                            semEstoque
                              ? styles.textoEstoqueZero
                              : estoqueBaixo
                                ? styles.textoEstoqueBaixo
                                : styles.textoEstoqueOk,
                          ]}
                        >
                          {semEstoque ? 'ESGOTADO' : precisaRepor ? 'REPOR' : 'EST.'}
                        </Text>
                      </View>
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
                  onPress={() => setModoModal('DETALHES')}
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
    </ModalFormularioTeclado>
  );
};

const styles = StyleSheet.create({
  cabecalho: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexShrink: 0,
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
    marginBottom: 12,
  },
  cabecalhoInfo: {
    flex: 1,
    marginRight: 12,
  },
  tituloCliente: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
    textTransform: 'uppercase',
  },
  badgeAtrasoModal: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  badgePenduradoHojeModal: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warningBorder,
  },
  textoBadgeAtrasoModal: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.danger,
  },
  textoBadgePenduradoHojeModal: {
    color: colors.warning,
  },
  botaoFecharModal: {
    padding: 6,
  },
  textoBotaoFecharModal: {
    fontSize: 20,
    color: colors.textSecondary,
    fontWeight: 'bold',
  },
  conteudo: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'space-between',
  },
  scrollDetalhes: {
    flex: 1,
  },
  scrollDetalhesConteudo: {
    paddingBottom: 8,
  },
  subtituloSecao: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.textSecondary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  estadoVazio: {
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 72,
  },
  textoVazio: {
    color: colors.textSecondary,
    fontSize: 15,
    textAlign: 'center',
    marginTop: 12,
  },
  linhaItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
  },
  infoItem: {
    flex: 1,
    marginRight: 8,
  },
  nomeItem: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  detalheUnitario: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  direitaItem: {
    alignItems: 'flex-end',
    gap: 6,
  },
  subtotalItem: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  controlesItemMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  botaoGuardarItem: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 7,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoGuardarItem: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  blocoCreditosModal: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
    gap: 8,
  },
  tituloCreditosModal: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.success,
  },
  linhaCreditoModal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.successBorder,
    paddingTop: 7,
  },
  textoCreditoModal: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  botaoUsarCreditoMini: {
    backgroundColor: colors.success,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 6,
  },
  textoBotaoUsarCreditoMini: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.onDark,
  },
  botaoResgatarCreditoMini: {
    backgroundColor: colors.primary,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 6,
  },
  textoBotaoResgatarCreditoMini: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  resumoDuploCredito: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  cardResumoMini: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  valorCreditoDisponivel: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.success,
    marginTop: 4,
  },
  valorSaldoMini: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginTop: 4,
  },
  inputCredito: {
    borderWidth: 1.5,
    borderColor: colors.success,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 54,
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  caixaPreviewCredito: {
    marginTop: 10,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  textoPreviewCredito: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.success,
  },
  nomeItemGuardar: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginTop: 4,
    textAlign: 'center',
  },
  textoExplicacaoGuardar: {
    marginTop: 12,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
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
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  textoBotaoMiniMenos: {
    color: colors.danger,
    fontWeight: 'bold',
    fontSize: 16,
    lineHeight: 18,
  },
  botaoMiniMais: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  textoBotaoMiniMais: {
    color: colors.onPrimary,
    fontWeight: 'bold',
    fontSize: 16,
    lineHeight: 18,
  },
  blocoPurrinha: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  cabecalhoPurrinha: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoPurrinha: {
    flex: 1,
    marginRight: 8,
  },
  tituloPurrinha: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  valorPurrinhaResumo: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  detalhePurrinha: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  botaoEstornarPurrinha: {
    marginTop: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 6,
    alignItems: 'center',
  },
  textoBotaoEstornarPurrinha: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: 'bold',
  },
  blocoParciais: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  cabecalhoParciais: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  tituloParciais: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.success,
  },
  totalParciais: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.success,
  },
  linhaParcial: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: colors.successBorder,
  },
  textoLinhaParcial: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  botaoEstornarParcial: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoEstornarParcial: {
    color: colors.danger,
    fontWeight: 'bold',
    fontSize: 12,
  },
  rodapeComanda: {
    flexShrink: 0,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    marginTop: 8,
  },
  resumoFinanceiroExtra: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  textoResumoBruto: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  textoResumoPago: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.success,
  },
  linhaTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  labelTotal: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  valorTotal: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  botaoPagarDepois: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1.5,
    borderColor: colors.warning,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  textoBotaoPagarDepois: {
    color: colors.warning,
    fontWeight: 'bold',
    fontSize: 13,
  },
  botaoDesmarcarPagarDepois: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  textoBotaoDesmarcarPagarDepois: {
    color: colors.textSecondary,
    fontWeight: 'bold',
    fontSize: 12,
  },
  botoesAcao: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexShrink: 0,
    gap: 8,
    marginTop: 6,
  },
  botao: {
    flex: 1,
    flexShrink: 0,
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoAdicionarProduto: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  textoBotaoAdicionar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
    fontSize: 12,
  },
  botaoParcial: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  textoBotaoParcial: {
    color: colors.warning,
    fontWeight: 'bold',
    fontSize: 12,
  },
  botaoFinalizarConta: {
    backgroundColor: colors.success,
  },
  textoBotaoFinalizar: {
    color: colors.onDark,
    fontWeight: 'bold',
    fontSize: 12,
  },
  conteudoParcial: {
    flexShrink: 1,
  },
  scrollParcialView: {
    flexShrink: 1,
    flexGrow: 0,
  },
  scrollParcial: {
    flexGrow: 1,
    paddingBottom: 14,
  },
  listaBusca: {
    flex: 1,
    minHeight: 0,
  },
  cardSaldoAtual: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  labelSaldoAtual: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  valorSaldoAtual: {
    fontSize: 26,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginTop: 4,
  },
  labelInputParcial: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  inputParcial: {
    borderWidth: 1.5,
    borderColor: colors.warning,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 54,
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  textoPreviewRestante: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '600',
    color: colors.warning,
  },
  botaoConfirmarParcial: {
    backgroundColor: colors.warning,
  },
  textoBotaoConfirmarParcial: {
    color: colors.onDark,
    fontWeight: 'bold',
  },
  barraPesquisaContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    minHeight: 46,
    backgroundColor: colors.background,
    borderRadius: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconeLupa: {
    fontSize: 18,
    marginRight: 8,
  },
  inputPesquisa: {
    flex: 1,
    height: 44,
    paddingVertical: 0,
    fontSize: 16,
    color: colors.textPrimary,
  },
  itemBusca: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    backgroundColor: colors.surface,
    gap: 10,
  },
  itemBuscaSelecionado: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: colors.primarySoft,
  },
  infoBusca: {
    flex: 1,
  },
  nomeProdutoBusca: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  precoProdutoBusca: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 4,
  },
  badgeEstoqueGrande: {
    minWidth: 74,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeEstoqueOk: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  badgeEstoqueBaixo: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warning,
  },
  badgeEstoqueZero: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.danger,
  },
  numeroEstoqueGrande: {
    fontSize: 24,
    fontWeight: '900',
    lineHeight: 28,
  },
  labelEstoqueGrande: {
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 0.4,
  },
  textoEstoqueOk: {
    color: colors.success,
  },
  textoEstoqueBaixo: {
    color: colors.warning,
  },
  textoEstoqueZero: {
    color: colors.danger,
  },
  painelQuantidade: {
    flexShrink: 0,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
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
    color: colors.textPrimary,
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
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotaoQtd: {
    color: colors.onPrimary,
    fontSize: 20,
    fontWeight: 'bold',
  },
  valorQuantidade: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    minWidth: 24,
    textAlign: 'center',
  },
  botaoVoltar: {
    backgroundColor: colors.surfaceMuted,
  },
  textoBotaoVoltar: {
    color: colors.textPrimary,
    fontWeight: 'bold',
  },
  botaoConfirmarAdicao: {
    backgroundColor: colors.primary,
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoConfirmar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
  scrollFechamento: {
    paddingBottom: 16,
  },
  linhaLabelFechamento: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  chipValorExato: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  textoChipValorExato: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  inputFecharConta: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 50,
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    marginBottom: 12,
  },
  caixaAvisoMenor: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  textoAvisoMenor: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.warning,
  },
  botaoIrParaParcial: {
    marginTop: 10,
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  textoBotaoIrParaParcial: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  caixaPagamentoExato: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  textoPagamentoExato: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.success,
  },
  blocoExcedente: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  cabecalhoExcedente: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  labelExcedente: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textSecondary,
    letterSpacing: 0.4,
  },
  valorExcedente: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.success,
  },
  labelEscolhaExcedente: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  listaOpcoesExcedente: {
    gap: 8,
    marginBottom: 10,
  },
  opcaoExcedente: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  opcaoExcedenteAtiva: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  textoOpcaoExcedente: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  textoOpcaoExcedenteAtiva: {
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  caixaResumoExcedente: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
  },
  textoResumoExcedente: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.success,
  },
  textoNotaEstoqueCredito: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 4,
  },
  caixaResumoExcedenteNeutro: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    marginTop: 4,
  },
  textoResumoExcedenteNeutro: {
    fontSize: 13,
    color: colors.textPrimary,
  },
  secaoCreditoItem: {
    marginTop: 4,
  },
  inputBuscaProdutoCredito: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  textoVazioPequeno: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 12,
  },
  listaProdutosCredito: {
    gap: 6,
    marginBottom: 10,
  },
  itemProdutoCredito: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  itemProdutoCreditoSelecionado: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  itemProdutoCreditoInsuficiente: {
    opacity: 0.55,
  },
  infoProdutoCredito: {
    flex: 1,
  },
  nomeProdutoCredito: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  precoProdutoCredito: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badgeMaxUnidades: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.success,
  },
  badgeMaxUnidadesZero: {
    color: colors.danger,
  },
  blocoAjusteItemCredito: {
    gap: 8,
  },
  blocoRestoFechamento: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 8,
    padding: 10,
  },
  tituloRestoFechamento: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.warning,
    marginBottom: 8,
  },
  linhaOpcoesResto: {
    flexDirection: 'row',
    gap: 8,
  },
  opcaoResto: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  opcaoRestoAtiva: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  textoOpcaoResto: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  textoOpcaoRestoAtiva: {
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
});
