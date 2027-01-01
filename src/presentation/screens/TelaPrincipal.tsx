import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  Keyboard,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Cliente } from '../../domain/entities/Cliente';
import {
  buscarResumoCreditoPorNome,
  ResumoCreditoCliente,
} from '../../domain/entities/Credito';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import { normalizarChaveCliente } from '../../domain/utils/clienteChave';
import { filtrarEOrdenarComandas } from '../../domain/utils/comandasLista';
import {
  formatarResumoToastFechamento,
  OpcoesFechamentoComExcedente,
} from '../../domain/utils/fechamentoConta';
import { formatarMoeda } from '../../domain/utils/moeda';
import { CardCliente } from '../components/CardCliente';
import { MenuLateral, TelaApp } from '../components/MenuLateral';
import { ModalDetalhesCliente } from '../components/ModalDetalhesCliente';
import { ModalFormularioTeclado } from '../components/ModalFormularioTeclado';
import {
  obterClientesEmCache,
  obterCreditosEmCache,
  obterProdutosEmCache,
  salvarClientesEmCache,
  salvarCreditosEmCache,
  salvarProdutosEmCache,
} from '../state/cacheSessao';
import { colors } from '../../theme/colors';

import { GerenciarAtendimentosUseCase } from '../../domain/usecases/GerenciarAtendimentosUseCase';
import { AdicionarProdutoClienteUseCase } from '../../domain/usecases/AdicionarProdutoClienteUseCase';
import { FinalizarContaUseCase } from '../../domain/usecases/FinalizarContaUseCase';
import { ControlarCardapioEstoqueUseCase } from '../../domain/usecases/ControlarCardapioEstoqueUseCase';
import { GerenciarCreditosUseCase } from '../../domain/usecases/GerenciarCreditosUseCase';

interface PendenciaFechamento {
  cliente: Cliente;
  movimentacaoIds: number[];
  mensagemToast: string;
}

interface TelaPrincipalProps {
  gerenciarAtendimentosUC: GerenciarAtendimentosUseCase;
  adicionarProdutoUC: AdicionarProdutoClienteUseCase;
  finalizarContaUC: FinalizarContaUseCase;
  controlarCardapioUC: ControlarCardapioEstoqueUseCase;
  gerenciarCreditosUC: GerenciarCreditosUseCase;
  aoIrParaCardapio: () => void;
  aoIrParaPurrinha: () => void;
  aoIrParaCreditos: () => void;
  aoSair: () => Promise<void>;
}

export const TelaPrincipal: React.FC<TelaPrincipalProps> = ({
  gerenciarAtendimentosUC,
  adicionarProdutoUC,
  finalizarContaUC,
  controlarCardapioUC,
  gerenciarCreditosUC,
  aoIrParaCardapio,
  aoIrParaPurrinha,
  aoIrParaCreditos,
  aoSair,
}) => {
  const [clientesAtivos, setClientesAtivos] = useState<Cliente[]>(
    () => obterClientesEmCache() ?? []
  );
  const [creditosPorCliente, setCreditosPorCliente] = useState<ResumoCreditoCliente[]>(
    () => obterCreditosEmCache() ?? []
  );
  const [carregandoInicial, setCarregandoInicial] = useState(
    () => obterClientesEmCache() === null
  );
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null);
  const [modalDetalhesVisivel, setModalDetalhesVisivel] = useState(false);

  const [modalNovoClienteVisivel, setModalNovoClienteVisivel] = useState(false);
  const [nomeNovoCliente, setNomeNovoCliente] = useState('');

  const [produtosFiltrados, setProdutosFiltrados] = useState<Produto[]>(
    () => obterProdutosEmCache() ?? []
  );
  const [rotuloBotaoPurrinha, setRotuloBotaoPurrinha] = useState(() => {
    const combosCache = (obterProdutosEmCache() ?? []).filter((p) => p.temPromocaoAtiva());
    return combosCache.length === 1
      ? `🎲 Purrinha (+${combosCache[0].getQtdPromocao()})`
      : '🎲 Purrinha';
  });
  const [qtdItensReposicao, setQtdItensReposicao] = useState(
    () => (obterProdutosEmCache() ?? []).filter((p) => p.precisaReposicao()).length
  );

  const [modalPurrinhaVisivel, setModalPurrinhaVisivel] = useState(false);
  const [clientePerdedorPurrinha, setClientePerdedorPurrinha] = useState<Cliente | null>(null);
  const [opcoesComboPurrinha, setOpcoesComboPurrinha] = useState<Produto[]>([]);

  const [pendenciaFechamento, setPendenciaFechamento] = useState<PendenciaFechamento | null>(null);
  const [processando, setProcessando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [menuVisivel, setMenuVisivel] = useState(false);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');

  const timerDesfazerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendenciaFechamentoRef = useRef<PendenciaFechamento | null>(null);
  const clienteSelecionadoIdRef = useRef<number | null>(null);
  const modalDetalhesVisivelRef = useRef(false);
  const montadoRef = useRef(true);
  const inputBuscaRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const atualizarPendenciaFechamento = (pendencia: PendenciaFechamento | null) => {
    pendenciaFechamentoRef.current = pendencia;
    if (montadoRef.current) {
      setPendenciaFechamento(pendencia);
    }
  };

  const finalizarPendenciaImediatamente = useCallback(async () => {
    if (timerDesfazerRef.current) {
      clearTimeout(timerDesfazerRef.current);
      timerDesfazerRef.current = null;
    }

    const pendente = pendenciaFechamentoRef.current;
    if (pendente) {
      atualizarPendenciaFechamento(null);
      try {
        await finalizarContaUC.arquivarDefinitivamente(pendente.cliente.getPedido().getId());
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Falha ao arquivar conta finalizada.';
        if (montadoRef.current) {
          Alert.alert('Erro', msg);
        }
      }
    }
  }, [finalizarContaUC]);

  const aplicarProdutosCarregados = useCallback((todosProdutos: Produto[]) => {
    salvarProdutosEmCache(todosProdutos);
    setQtdItensReposicao(todosProdutos.filter((p) => p.precisaReposicao()).length);
    const combos = todosProdutos.filter((p) => p.temPromocaoAtiva());
    if (combos.length === 1) {
      setRotuloBotaoPurrinha(`🎲 Purrinha (+${combos[0].getQtdPromocao()})`);
    } else {
      setRotuloBotaoPurrinha('🎲 Purrinha');
    }
  }, []);

  const carregarDadosIniciais = useCallback(async () => {
    try {
      const [lista, todosProdutos, listaCreditos] = await Promise.all([
        gerenciarAtendimentosUC.listarClientesAtivos(),
        controlarCardapioUC.listarCardapio(),
        gerenciarCreditosUC
          .listarCreditosPorCliente()
          .catch(() => obterCreditosEmCache() ?? []),
      ]);

      if (!montadoRef.current) return;

      salvarClientesEmCache(lista);
      setClientesAtivos(lista);
      aplicarProdutosCarregados(todosProdutos);
      salvarCreditosEmCache(listaCreditos);
      setCreditosPorCliente(listaCreditos);
      setCarregandoInicial(false);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Falha ao carregar atendimentos.';
      if (montadoRef.current) {
        setCarregandoInicial(false);
        Alert.alert('Erro', msg);
      }
    }
  }, [gerenciarAtendimentosUC, controlarCardapioUC, gerenciarCreditosUC, aplicarProdutosCarregados]);

  useEffect(() => {
    let ativo = true;
    montadoRef.current = true;

    const carregar = async () => {
      try {
        const [lista, todosProdutos, listaCreditos] = await Promise.all([
          gerenciarAtendimentosUC.listarClientesAtivos(),
          controlarCardapioUC.listarCardapio(),
          gerenciarCreditosUC
            .listarCreditosPorCliente()
            .catch(() => obterCreditosEmCache() ?? []),
        ]);

        if (!ativo) return;

        salvarClientesEmCache(lista);
        setClientesAtivos(lista);
        aplicarProdutosCarregados(todosProdutos);
        salvarCreditosEmCache(listaCreditos);
        setCreditosPorCliente(listaCreditos);
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : 'Falha ao carregar atendimentos.';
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
      if (estado !== 'active' || !ativo) return;
      void carregar();
      if (modalDetalhesVisivelRef.current && clienteSelecionadoIdRef.current !== null) {
        const idSelecionado = clienteSelecionadoIdRef.current;
        void gerenciarAtendimentosUC
          .visualizarDetalhesConsumo(idSelecionado)
          .then((atualizado) => {
            if (ativo) {
              setClienteSelecionado(atualizado);
            }
          })
          .catch(() => {
            if (ativo) {
              setModalDetalhesVisivel(false);
              setClienteSelecionado(null);
            }
          });
      }
    });

    return () => {
      ativo = false;
      montadoRef.current = false;
      appStateSubscription.remove();
      if (timerDesfazerRef.current) {
        clearTimeout(timerDesfazerRef.current);
        timerDesfazerRef.current = null;
      }
    };
  }, [gerenciarAtendimentosUC, controlarCardapioUC, gerenciarCreditosUC, aplicarProdutosCarregados]);

  useEffect(() => {
    clienteSelecionadoIdRef.current = clienteSelecionado?.getId() ?? null;
  }, [clienteSelecionado]);

  useEffect(() => {
    modalDetalhesVisivelRef.current = modalDetalhesVisivel;
  }, [modalDetalhesVisivel]);

  const handleAtualizar = async () => {
    if (atualizando) return;
    setAtualizando(true);
    try {
      await carregarDadosIniciais();
    } finally {
      if (montadoRef.current) {
        setAtualizando(false);
      }
    }
  };

  const atualizarClienteSelecionado = async (clienteId: number) => {
    const atualizado = await gerenciarAtendimentosUC.visualizarDetalhesConsumo(clienteId);
    if (montadoRef.current) {
      setClienteSelecionado(atualizado);
    }
  };

  const handleNavegarParaCardapio = async () => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();
      aoIrParaCardapio();
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleNavegarParaPurrinha = async () => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();
      aoIrParaPurrinha();
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleNavegarParaCreditos = async () => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();
      aoIrParaCreditos();
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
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
            await finalizarPendenciaImediatamente();
            await aoSair();
          } catch (erro: unknown) {
            const msg = erro instanceof Error ? erro.message : 'Falha ao encerrar sessão.';
            if (montadoRef.current) {
              Alert.alert('Erro', msg);
            }
          } finally {
            if (montadoRef.current) setProcessando(false);
          }
        },
      },
    ]);
  };

  const handleCriarCliente = async () => {
    if (processando) return;
    setProcessando(true);
    try {
      const novoCliente = await gerenciarAtendimentosUC.abrirAtendimento(nomeNovoCliente);
      setNomeNovoCliente('');
      setModalNovoClienteVisivel(false);
      if (termoBusca.trim().length > 0) {
        setTermoBusca('');
        setBuscaAberta(false);
      }
      setClientesAtivos((prev) => {
        const atualizada = [...prev, novoCliente];
        salvarClientesEmCache(atualizada);
        return atualizada;
      });
      void carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Não foi possível abrir o atendimento.';
      Alert.alert('Atenção', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleClicarNoCard = async (cliente: Cliente) => {
    if (processando) return;
    Keyboard.dismiss();
    setClienteSelecionado(cliente);
    const produtosCache = obterProdutosEmCache();
    if (produtosCache) {
      setProdutosFiltrados(produtosCache);
    }
    setModalDetalhesVisivel(true);

    try {
      await atualizarClienteSelecionado(cliente.getId());
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao atualizar comanda.';
      if (montadoRef.current) {
        Alert.alert('Erro', msg);
      }
    }
  };

  const handleBuscarProduto = async (termo: string) => {
    const termoLimpo = termo.trim().toLowerCase();
    const produtosCache = obterProdutosEmCache();

    if (produtosCache) {
      const filtrados =
        termoLimpo.length === 0
          ? produtosCache
          : produtosCache.filter((p) => p.getNome().toLowerCase().includes(termoLimpo));
      setProdutosFiltrados(filtrados);

      if (termoLimpo.length > 0) {
        return;
      }
    }

    try {
      const lista = await controlarCardapioUC.buscarProdutosPorNome(termo);
      if (!montadoRef.current) return;
      if (termoLimpo.length === 0) {
        aplicarProdutosCarregados(lista);
      }
      setProdutosFiltrados(lista);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao buscar produtos.';
      Alert.alert('Erro', msg);
    }
  };

  const handleAdicionarProduto = async (
    pedidoId: number,
    produtoId: number,
    quantidade: number
  ) => {
    try {
      const resultado = await adicionarProdutoUC.executar(pedidoId, produtoId, quantidade);

      if (resultado.emitirAlertaEstoqueZerado && resultado.mensagemAlerta) {
        Alert.alert('Aviso de Estoque', resultado.mensagemAlerta);
      }

      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao adicionar item.';
      Alert.alert('Erro ao adicionar item', msg);
    }
  };

  const handleAjustarQuantidadeItem = async (
    pedidoId: number,
    itemId: number,
    delta: number
  ) => {
    try {
      const resultado = await adicionarProdutoUC.ajustarQuantidadeItem(pedidoId, itemId, delta);

      if (resultado.emitirAlertaEstoqueZerado && resultado.mensagemAlerta) {
        Alert.alert('Aviso de Estoque', resultado.mensagemAlerta);
      }

      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao atualizar item.';
      Alert.alert('Erro', msg);
    }
  };

  const handleRegistrarPagamentoParcial = async (pedidoId: number, valor: number) => {
    try {
      await finalizarContaUC.registrarPagamentoParcial(pedidoId, valor);
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao registrar pagamento parcial.';
      Alert.alert('Erro', msg);
    }
  };

  const handleEstornarPagamentoParcial = async (pagamentoId: number) => {
    try {
      await finalizarContaUC.estornarPagamentoParcial(pagamentoId);
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao estornar pagamento parcial.';
      Alert.alert('Erro', msg);
    }
  };

  const handleEstornarRodadaPurrinha = async (rodada: RodadaPurrinha) => {
    try {
      await adicionarProdutoUC.estornarRodadaPurrinha(rodada.getId());
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao estornar rodada de Purrinha.';
      Alert.alert('Erro', msg);
    }
  };

  const handleMarcarPagarDepois = async (cliente: Cliente) => {
    try {
      await finalizarContaUC.marcarPagarDepois(cliente.getPedido().getId());
      setModalDetalhesVisivel(false);
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao marcar como "Pagar depois".';
      Alert.alert('Atenção', msg);
    }
  };

  const handleDesmarcarPagarDepois = async (cliente: Cliente) => {
    try {
      await finalizarContaUC.desmarcarPagarDepois(cliente.getPedido().getId());
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao remover "Pagar depois".';
      Alert.alert('Erro', msg);
    }
  };

  const confirmarComboPurrinha = async (cliente: Cliente, produtoCombo: Produto) => {
    if (processando) return;
    setProcessando(true);
    try {
      const resultado = await adicionarProdutoUC.registrarDerrotaPurrinha(
        cliente.getPedido().getId(),
        produtoCombo
      );
      setModalPurrinhaVisivel(false);
      setClientePerdedorPurrinha(null);

      if (resultado.emitirAlertaEstoqueZerado && resultado.mensagemAlerta) {
        Alert.alert('Aviso de Estoque', resultado.mensagemAlerta);
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Falha ao registrar Purrinha.';
      Alert.alert('Atenção', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handlePerderPurrinha = async (cliente: Cliente) => {
    if (processando) return;
    try {
      const produtosCache = obterProdutosEmCache();
      const combosDisponiveis = produtosCache
        ? produtosCache.filter((p) => p.temPromocaoAtiva())
        : await adicionarProdutoUC.listarOpcoesPurrinha();

      if (combosDisponiveis.length === 0) {
        Alert.alert(
          'Nenhum Combo Cadastrado',
          'Cadastre pelo menos um produto com promoção por lote (ex: Cracudinha 3 por R$ 12) lá no Cardápio!'
        );
        return;
      }

      if (combosDisponiveis.length === 1) {
        const unicoCombo = combosDisponiveis[0];
        const precoFormatado = formatarMoeda(unicoCombo.getPrecoPromocao());
        Alert.alert(
          '🎲 Perdeu na Purrinha!',
          `Adicionar ${unicoCombo.getQtdPromocao()}x ${unicoCombo.getNome()} (+${precoFormatado}) na conta de "${cliente.getNome()}"? (Estoque atual: ${unicoCombo.getQuantidadeEstoque()})`,
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: `Confirmar (+${precoFormatado})`,
              onPress: () => {
                void confirmarComboPurrinha(cliente, unicoCombo);
              },
            },
          ]
        );
        return;
      }

      setClientePerdedorPurrinha(cliente);
      setOpcoesComboPurrinha(combosDisponiveis);
      setModalPurrinhaVisivel(true);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao listar combos.';
      Alert.alert('Erro', msg);
    }
  };

  const iniciarTimerArquivamento = (pedidoId: number) => {
    timerDesfazerRef.current = setTimeout(() => {
      void (async () => {
        try {
          await finalizarContaUC.arquivarDefinitivamente(pedidoId);
        } catch (erro: unknown) {
          const msg =
            erro instanceof Error ? erro.message : 'Erro ao arquivar comanda.';
          if (montadoRef.current) {
            Alert.alert('Erro', msg);
          }
        } finally {
          timerDesfazerRef.current = null;
          if (pendenciaFechamentoRef.current?.cliente.getPedido().getId() === pedidoId) {
            atualizarPendenciaFechamento(null);
          }
        }
      })();
    }, 5000);
  };

  const handleMarcarComoPago = async (cliente: Cliente) => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();

      const pedidoId = cliente.getPedido().getId();
      await finalizarContaUC.concluirPagamento(pedidoId);
      atualizarPendenciaFechamento({
        cliente,
        movimentacaoIds: [],
        mensagemToast: `Conta de "${cliente.getNome()}" finalizada.`,
      });
      setClientesAtivos((prev) => {
        const atualizada = prev.filter((c) => c.getPedido().getId() !== pedidoId);
        salvarClientesEmCache(atualizada);
        return atualizada;
      });
      void carregarDadosIniciais();
      iniciarTimerArquivamento(pedidoId);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao finalizar conta.';
      Alert.alert('Erro', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleFecharContaComExcedente = async (
    cliente: Cliente,
    opcoes: OpcoesFechamentoComExcedente
  ) => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();

      const pedidoId = cliente.getPedido().getId();
      const resultado = await finalizarContaUC.fecharContaComExcedente(pedidoId, opcoes);
      atualizarPendenciaFechamento({
        cliente,
        movimentacaoIds: resultado.movimentacaoIds,
        mensagemToast: formatarResumoToastFechamento(cliente.getNome(), resultado),
      });
      setClientesAtivos((prev) => {
        const atualizada = prev.filter((c) => c.getPedido().getId() !== pedidoId);
        salvarClientesEmCache(atualizada);
        return atualizada;
      });
      void carregarDadosIniciais();
      iniciarTimerArquivamento(pedidoId);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao finalizar conta.';
      Alert.alert('Erro', msg);
      throw erro;
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleDesfazerPagamento = async () => {
    const pendente = pendenciaFechamentoRef.current;
    if (!pendente || processando) return;

    setProcessando(true);
    try {
      if (timerDesfazerRef.current) {
        clearTimeout(timerDesfazerRef.current);
        timerDesfazerRef.current = null;
      }

      const pedidoId = pendente.cliente.getPedido().getId();
      if (pendente.movimentacaoIds.length > 0) {
        await finalizarContaUC.desfazerFechamento(pedidoId, pendente.movimentacaoIds);
      } else {
        await finalizarContaUC.desfazerPagamento(pedidoId);
      }
      atualizarPendenciaFechamento(null);
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao desfazer pagamento.';
      Alert.alert('Erro ao desfazer', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleUsarCreditoDinheiro = async (
    pedidoId: number,
    creditoId: number,
    valor: number
  ) => {
    try {
      await gerenciarCreditosUC.usarCreditoDinheiroNaComanda(pedidoId, creditoId, valor);
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao abater com crédito.';
      Alert.alert('Erro', msg);
    }
  };

  const handleResgatarCreditoItem = async (creditoId: number, pedidoId: number) => {
    try {
      const res = await gerenciarCreditosUC.resgatarCreditoItem(creditoId, 1, pedidoId);
      if (res.emitirAlertaEstoqueZerado && res.mensagemAlerta) {
        Alert.alert('Aviso de Estoque', res.mensagemAlerta);
      }
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao resgatar item de crédito.';
      Alert.alert('Erro', msg);
    }
  };

  const handleConverterItemEmCredito = async (
    pedidoId: number,
    itemId: number,
    quantidade: number
  ) => {
    try {
      const res = await gerenciarCreditosUC.converterItemComandaEmCredito(
        pedidoId,
        itemId,
        quantidade
      );
      Alert.alert(
        'Crédito Salvo',
        `${quantidade}x ${res.produtoNome} guardado como crédito (${res.quantidadeDisponivel} un. disponíveis).`
      );
      if (clienteSelecionado) {
        await atualizarClienteSelecionado(clienteSelecionado.getId());
      }
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao guardar item como crédito.';
      Alert.alert('Atenção', msg);
    }
  };

  const handleNavegarPeloMenu = (destino: TelaApp) => {
    if (destino === 'CARDAPIO') {
      void handleNavegarParaCardapio();
    } else if (destino === 'PURRINHA') {
      void handleNavegarParaPurrinha();
    } else if (destino === 'CREDITOS') {
      void handleNavegarParaCreditos();
    }
  };

  const qtdClientesComCredito = useMemo(
    () => creditosPorCliente.filter((r) => r.temSaldoAtivo).length,
    [creditosPorCliente]
  );

  const sugestoesClientesComCredito = useMemo(() => {
    const ativosComCredito = creditosPorCliente.filter((r) => r.temSaldoAtivo);
    const filtro = normalizarChaveCliente(nomeNovoCliente);
    if (!filtro) return ativosComCredito.slice(0, 6);
    return ativosComCredito
      .filter((r) => r.chaveCliente.includes(filtro) && r.chaveCliente !== filtro)
      .slice(0, 6);
  }, [creditosPorCliente, nomeNovoCliente]);

  const resumoCreditoSelecionado = useMemo(
    () =>
      clienteSelecionado
        ? buscarResumoCreditoPorNome(creditosPorCliente, clienteSelecionado.getNome())
        : null,
    [creditosPorCliente, clienteSelecionado]
  );

  const clientesExibidos = useMemo(
    () => filtrarEOrdenarComandas(clientesAtivos, termoBusca),
    [clientesAtivos, termoBusca]
  );

  const buscaAtiva = buscaAberta || termoBusca.length > 0;
  const temFiltroBusca = normalizarChaveCliente(termoBusca).length > 0;

  const handleAlternarBusca = () => {
    if (buscaAtiva) {
      setTermoBusca('');
      setBuscaAberta(false);
      Keyboard.dismiss();
      return;
    }
    setBuscaAberta(true);
    setTimeout(() => {
      inputBuscaRef.current?.focus();
    }, 50);
  };

  const handleLimparBusca = () => {
    setTermoBusca('');
    inputBuscaRef.current?.focus();
  };

  const handleFecharBusca = () => {
    setTermoBusca('');
    setBuscaAberta(false);
    Keyboard.dismiss();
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
          <Text style={styles.tituloApp}>Amarelo</Text>
        </View>

        <View style={styles.botoesTopo}>
          <TouchableOpacity
            style={[styles.botaoIconeTopo, buscaAtiva && styles.botaoIconeTopoAtivo]}
            disabled={processando}
            onPress={handleAlternarBusca}
            accessibilityLabel={buscaAtiva ? 'Fechar busca de comandas' : 'Buscar comanda por nome'}
            hitSlop={4}
          >
            <MaterialCommunityIcons name="magnify" size={24} color={colors.onPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoIconeTopo}
            disabled={processando}
            onPress={() => {
              void handleNavegarParaPurrinha();
            }}
            accessibilityLabel="Abrir Placar da Purrinha"
            hitSlop={4}
          >
            <MaterialCommunityIcons
              name="dice-multiple-outline"
              size={24}
              color={colors.onPrimary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoIconeTopo}
            disabled={processando}
            onPress={() => {
              void handleNavegarParaCardapio();
            }}
            accessibilityLabel={
              qtdItensReposicao > 0
                ? `Abrir Cardápio e Estoque (${qtdItensReposicao} itens para repor)`
                : 'Abrir Cardápio e Estoque'
            }
            hitSlop={4}
          >
            <MaterialCommunityIcons
              name="clipboard-list-outline"
              size={24}
              color={colors.onPrimary}
            />
            {qtdItensReposicao > 0 && (
              <View style={styles.badgeReposicaoTopo}>
                <Text style={styles.textoBadgeReposicaoTopo}>
                  {qtdItensReposicao > 99 ? '99+' : qtdItensReposicao}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoIconeTopo}
            disabled={processando || atualizando}
            onPress={() => {
              void handleAtualizar();
            }}
            accessibilityLabel="Atualizar comandas"
            hitSlop={4}
          >
            <MaterialCommunityIcons name="refresh" size={24} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {buscaAtiva && (
        <View style={styles.barraBusca}>
          <View style={styles.caixaInputBusca}>
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={colors.textSecondary}
              style={styles.iconeInputBusca}
            />
            <TextInput
              ref={inputBuscaRef}
              style={styles.inputBusca}
              placeholder="Buscar comanda por nome..."
              placeholderTextColor={colors.textSecondary}
              value={termoBusca}
              onChangeText={setTermoBusca}
              autoFocus={true}
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
            {termoBusca.length > 0 && (
              <TouchableOpacity
                style={styles.botaoLimparBusca}
                onPress={handleLimparBusca}
                accessibilityLabel="Limpar busca"
                hitSlop={8}
              >
                <MaterialCommunityIcons
                  name="close-circle"
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={styles.botaoFecharBusca}
            onPress={handleFecharBusca}
            accessibilityLabel="Fechar barra de busca"
            hitSlop={6}
          >
            <Text style={styles.textoBotaoFecharBusca}>Fechar</Text>
          </TouchableOpacity>
        </View>
      )}

      <MenuLateral
        visivel={menuVisivel}
        telaAtual="PRINCIPAL"
        desabilitado={processando}
        qtdItensReposicao={qtdItensReposicao}
        qtdClientesComCredito={qtdClientesComCredito}
        aoFechar={() => setMenuVisivel(false)}
        aoNavegar={handleNavegarPeloMenu}
        aoSair={handleConfirmarLogout}
      />

      {carregandoInicial && clientesAtivos.length === 0 ? (
        <View style={styles.estadoCarregando}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.textoCarregando}>Carregando comandas...</Text>
        </View>
      ) : clientesAtivos.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.estadoVazio}
          keyboardShouldPersistTaps="handled"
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
          <Text style={styles.iconeVazio}>🍻</Text>
          <Text style={styles.tituloVazio}>Nenhum cliente no momento</Text>
          <Text style={styles.subtituloVazio}>
            Toque no botão &quot;+&quot; abaixo para iniciar o primeiro atendimento na rua ou puxe para atualizar.
          </Text>
        </ScrollView>
      ) : clientesExibidos.length === 0 && temFiltroBusca ? (
        <ScrollView
          contentContainerStyle={styles.estadoVazio}
          keyboardShouldPersistTaps="handled"
        >
          <MaterialCommunityIcons
            name="magnify-close"
            size={48}
            color={colors.textSecondary}
            style={styles.iconeBuscaVazia}
          />
          <Text style={styles.tituloVazio}>Nenhuma comanda encontrada</Text>
          <Text style={styles.subtituloVazio}>
            Não encontramos nenhum cliente com &quot;{termoBusca.trim()}&quot;.
          </Text>
          <TouchableOpacity style={styles.botaoLimparBuscaVazio} onPress={handleLimparBusca}>
            <Text style={styles.textoBotaoLimparBuscaVazio}>Limpar busca</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <FlatList
          data={clientesExibidos}
          keyExtractor={(item) => String(item.getId())}
          numColumns={2}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.listaCards}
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
          renderItem={({ item }) => (
            <CardCliente
              cliente={item}
              resumoCredito={buscarResumoCreditoPorNome(creditosPorCliente, item.getNome())}
              rotuloBotaoPurrinha={rotuloBotaoPurrinha}
              desabilitado={processando}
              aoClicarNoCard={handleClicarNoCard}
              aoMarcarComoPago={handleMarcarComoPago}
              aoPerderPurrinha={handlePerderPurrinha}
            />
          )}
        />
      )}

      {pendenciaFechamento && (
        <View style={styles.barraDesfazer}>
          <Text style={styles.textoDesfazer} numberOfLines={2}>
            {pendenciaFechamento.mensagemToast}
          </Text>
          <TouchableOpacity
            onPress={handleDesfazerPagamento}
            disabled={processando}
            style={styles.botaoDesfazer}
          >
            <Text style={styles.textoBotaoDesfazer}>DESFAZER</Text>
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity
        style={styles.botaoFlutuanteMais}
        activeOpacity={0.85}
        disabled={processando}
        onPress={() => setModalNovoClienteVisivel(true)}
      >
        <Text style={styles.iconeMais}>+</Text>
      </TouchableOpacity>

      <ModalFormularioTeclado
        visivel={modalNovoClienteVisivel}
        variante="centralizado"
        aoSolicitarFechar={() => {
          if (!processando) setModalNovoClienteVisivel(false);
        }}
      >
        <Text style={styles.tituloModalNovo}>Novo Atendimento</Text>
        <TextInput
          style={styles.inputNomeCliente}
          placeholder="Nome do cliente (ex: João, Mesa Calçada)"
          placeholderTextColor={colors.textSecondary}
          value={nomeNovoCliente}
          onChangeText={setNomeNovoCliente}
          autoFocus={true}
          returnKeyType="done"
          onSubmitEditing={() => {
            void handleCriarCliente();
          }}
        />
        {sugestoesClientesComCredito.length > 0 && (
          <View style={styles.blocoSugestoesNovo}>
            <Text style={styles.labelSugestoesNovo}>Clientes com crédito ativo:</Text>
            <View style={styles.chipsSugestoesNovo}>
              {sugestoesClientesComCredito.map((r) => (
                <TouchableOpacity
                  key={r.chaveCliente}
                  style={styles.chipSugestaoNovo}
                  onPress={() => setNomeNovoCliente(r.clienteNome)}
                >
                  <Text style={styles.textoChipSugestaoNovo}>💳 {r.clienteNome}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        <View style={styles.botoesModalNovo}>
          <TouchableOpacity
            style={[styles.botaoModal, styles.botaoCancelar]}
            disabled={processando}
            onPress={() => {
              setNomeNovoCliente('');
              setModalNovoClienteVisivel(false);
            }}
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
            onPress={handleCriarCliente}
          >
            <Text style={styles.textoBotaoSalvar}>
              {processando ? 'ABRINDO...' : 'ABRIR CONTA'}
            </Text>
          </TouchableOpacity>
        </View>
      </ModalFormularioTeclado>

      <Modal
        visible={modalPurrinhaVisivel}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          if (!processando) setModalPurrinhaVisivel(false);
        }}
      >
        <View style={styles.fundoModalNovo}>
          <View style={styles.caixaModalNovo}>
            <Text style={styles.tituloModalNovo}>
              🎲 Purrinha: {clientePerdedorPurrinha?.getNome()}
            </Text>
            <Text style={styles.subtituloModalPurrinha}>
              Qual combo o cliente perdeu na rodada?
            </Text>

            {opcoesComboPurrinha.map((prod) => {
              const estoque = prod.getQuantidadeEstoque();
              const semEstoque = estoque === 0;
              const precisaRepor = prod.precisaReposicao();
              const estoqueBaixo =
                !semEstoque &&
                (prod.temEstoqueMinimoConfigurado() ? precisaRepor : estoque <= 5);

              return (
                <TouchableOpacity
                  key={prod.getId()}
                  style={[styles.botaoOpcaoCombo, processando && styles.botaoDesabilitado]}
                  disabled={processando}
                  onPress={() => {
                    if (clientePerdedorPurrinha) {
                      void confirmarComboPurrinha(clientePerdedorPurrinha, prod);
                    }
                  }}
                >
                  <View style={styles.infoOpcaoCombo}>
                    <Text style={styles.nomeOpcaoCombo}>{prod.getNome()}</Text>
                    <Text style={styles.detalheOpcaoCombo}>
                      Leva {prod.getQtdPromocao()} unidades • + {formatarMoeda(prod.getPrecoPromocao())}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.badgeEstoqueCombo,
                      semEstoque
                        ? styles.badgeEstoqueZero
                        : estoqueBaixo
                          ? styles.badgeEstoqueBaixo
                          : styles.badgeEstoqueOk,
                    ]}
                  >
                    <Text
                      style={[
                        styles.numeroEstoqueCombo,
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
                        styles.labelEstoqueCombo,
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
            })}

            <TouchableOpacity
              style={[
                styles.botaoModal,
                styles.botaoCancelar,
                { marginTop: 12, alignItems: 'center' },
              ]}
              disabled={processando}
              onPress={() => setModalPurrinhaVisivel(false)}
            >
              <Text style={styles.textoBotaoCancelar}>CANCELAR</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ModalDetalhesCliente
        key={`${clienteSelecionado?.getId() ?? 'none'}-${modalDetalhesVisivel ? 'open' : 'closed'}`}
        visivel={modalDetalhesVisivel}
        cliente={clienteSelecionado}
        resumoCredito={resumoCreditoSelecionado}
        produtosCardapio={produtosFiltrados}
        aoFecharModal={() => setModalDetalhesVisivel(false)}
        aoBuscarProduto={handleBuscarProduto}
        aoAdicionarProduto={handleAdicionarProduto}
        aoAjustarQuantidadeItem={handleAjustarQuantidadeItem}
        aoRegistrarPagamentoParcial={handleRegistrarPagamentoParcial}
        aoEstornarPagamentoParcial={handleEstornarPagamentoParcial}
        aoEstornarRodadaPurrinha={handleEstornarRodadaPurrinha}
        aoUsarCreditoDinheiro={handleUsarCreditoDinheiro}
        aoResgatarCreditoItem={handleResgatarCreditoItem}
        aoConverterItemEmCredito={handleConverterItemEmCredito}
        aoMarcarPagarDepois={handleMarcarPagarDepois}
        aoDesmarcarPagarDepois={handleDesmarcarPagarDepois}
        aoFinalizarConta={handleMarcarComoPago}
        aoFecharContaComExcedente={handleFecharContaComExcedente}
      />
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
  tituloApp: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.onPrimary,
    letterSpacing: 0.3,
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
    position: 'relative',
  },
  botaoIconeTopoAtivo: {
    backgroundColor: colors.primarySoft,
  },
  barraBusca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  caixaInputBusca: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
  },
  iconeInputBusca: {
    marginRight: 6,
  },
  inputBusca: {
    flex: 1,
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  botaoLimparBusca: {
    paddingLeft: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  botaoFecharBusca: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  textoBotaoFecharBusca: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  iconeBuscaVazia: {
    marginBottom: 12,
  },
  botaoLimparBuscaVazio: {
    marginTop: 16,
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  textoBotaoLimparBuscaVazio: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: 'bold',
  },
  badgeReposicaoTopo: {
    position: 'absolute',
    top: 3,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.warning,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBadgeReposicaoTopo: {
    color: colors.onDark,
    fontSize: 9,
    fontWeight: 'bold',
    lineHeight: 11,
  },
  listaCards: {
    padding: 8,
    paddingBottom: 100,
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
  },
  subtituloVazio: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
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
  barraDesfazer: {
    position: 'absolute',
    bottom: 96,
    left: 16,
    right: 16,
    backgroundColor: colors.toastBackground,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 6,
  },
  textoDesfazer: {
    color: colors.onDark,
    fontSize: 14,
    flex: 1,
    marginRight: 12,
  },
  botaoDesfazer: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  textoBotaoDesfazer: {
    color: colors.primary,
    fontWeight: 'bold',
    fontSize: 14,
  },
  fundoModalNovo: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  fundoModalTeclado: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  scrollModal: {
    flex: 1,
  },
  scrollModalNovo: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  caixaModalNovo: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 5,
  },
  tituloModalNovo: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtituloModalPurrinha: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  botaoOpcaoCombo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  infoOpcaoCombo: {
    flex: 1,
  },
  nomeOpcaoCombo: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.onPrimary,
  },
  detalheOpcaoCombo: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 3,
  },
  badgeEstoqueCombo: {
    minWidth: 68,
    paddingVertical: 5,
    paddingHorizontal: 8,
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
  numeroEstoqueCombo: {
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 26,
  },
  labelEstoqueCombo: {
    fontSize: 9,
    fontWeight: 'bold',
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
  inputNomeCliente: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    marginBottom: 14,
    marginTop: 8,
  },
  blocoSugestoesNovo: {
    marginBottom: 16,
  },
  labelSugestoesNovo: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  chipsSugestoesNovo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipSugestaoNovo: {
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  textoChipSugestaoNovo: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.success,
  },
  botoesModalNovo: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    flexShrink: 0,
    gap: 12,
  },
  botaoModal: {
    minHeight: 42,
    flexShrink: 0,
    justifyContent: 'center',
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
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoSalvar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
});
