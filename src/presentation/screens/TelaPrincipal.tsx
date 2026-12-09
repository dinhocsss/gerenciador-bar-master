import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Cliente } from '../../domain/entities/Cliente';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import { formatarMoeda } from '../../domain/utils/moeda';
import { CardCliente } from '../components/CardCliente';
import { ModalDetalhesCliente } from '../components/ModalDetalhesCliente';

import { GerenciarAtendimentosUseCase } from '../../domain/usecases/GerenciarAtendimentosUseCase';
import { AdicionarProdutoClienteUseCase } from '../../domain/usecases/AdicionarProdutoClienteUseCase';
import { FinalizarContaUseCase } from '../../domain/usecases/FinalizarContaUseCase';
import { ControlarCardapioEstoqueUseCase } from '../../domain/usecases/ControlarCardapioEstoqueUseCase';

interface TelaPrincipalProps {
  gerenciarAtendimentosUC: GerenciarAtendimentosUseCase;
  adicionarProdutoUC: AdicionarProdutoClienteUseCase;
  finalizarContaUC: FinalizarContaUseCase;
  controlarCardapioUC: ControlarCardapioEstoqueUseCase;
  aoIrParaCardapio: () => void;
  aoIrParaPurrinha: () => void;
  aoSair: () => Promise<void>;
}

export const TelaPrincipal: React.FC<TelaPrincipalProps> = ({
  gerenciarAtendimentosUC,
  adicionarProdutoUC,
  finalizarContaUC,
  controlarCardapioUC,
  aoIrParaCardapio,
  aoIrParaPurrinha,
  aoSair,
}) => {
  const [clientesAtivos, setClientesAtivos] = useState<Cliente[]>([]);
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(null);
  const [modalDetalhesVisivel, setModalDetalhesVisivel] = useState(false);

  const [modalNovoClienteVisivel, setModalNovoClienteVisivel] = useState(false);
  const [nomeNovoCliente, setNomeNovoCliente] = useState('');

  const [produtosFiltrados, setProdutosFiltrados] = useState<Produto[]>([]);
  const [rotuloBotaoPurrinha, setRotuloBotaoPurrinha] = useState('🎲 Purrinha');

  const [modalPurrinhaVisivel, setModalPurrinhaVisivel] = useState(false);
  const [clientePerdedorPurrinha, setClientePerdedorPurrinha] = useState<Cliente | null>(null);
  const [opcoesComboPurrinha, setOpcoesComboPurrinha] = useState<Produto[]>([]);

  const [clienteRecemPago, setClienteRecemPago] = useState<Cliente | null>(null);
  const [processando, setProcessando] = useState(false);

  const timerDesfazerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clienteRecemPagoRef = useRef<Cliente | null>(null);
  const montadoRef = useRef(true);

  const atualizarClienteRecemPago = (cliente: Cliente | null) => {
    clienteRecemPagoRef.current = cliente;
    if (montadoRef.current) {
      setClienteRecemPago(cliente);
    }
  };

  const finalizarPendenciaImediatamente = useCallback(async () => {
    if (timerDesfazerRef.current) {
      clearTimeout(timerDesfazerRef.current);
      timerDesfazerRef.current = null;
    }

    const pendente = clienteRecemPagoRef.current;
    if (pendente) {
      atualizarClienteRecemPago(null);
      try {
        await finalizarContaUC.arquivarDefinitivamente(pendente.getPedido().getId());
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Falha ao arquivar conta finalizada.';
        if (montadoRef.current) {
          Alert.alert('Erro', msg);
        }
      }
    }
  }, [finalizarContaUC]);

  const carregarDadosIniciais = useCallback(async () => {
    try {
      const [lista, combos] = await Promise.all([
        gerenciarAtendimentosUC.listarClientesAtivos(),
        adicionarProdutoUC.listarOpcoesPurrinha(),
      ]);

      if (!montadoRef.current) return;

      setClientesAtivos(lista);
      if (combos.length === 1) {
        setRotuloBotaoPurrinha(`🎲 Purrinha (+${combos[0].getQtdPromocao()})`);
      } else {
        setRotuloBotaoPurrinha('🎲 Purrinha');
      }
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Falha ao carregar atendimentos.';
      if (montadoRef.current) {
        Alert.alert('Erro', msg);
      }
    }
  }, [gerenciarAtendimentosUC, adicionarProdutoUC]);

  useEffect(() => {
    let ativo = true;
    montadoRef.current = true;

    const carregar = async () => {
      try {
        const [lista, combos] = await Promise.all([
          gerenciarAtendimentosUC.listarClientesAtivos(),
          adicionarProdutoUC.listarOpcoesPurrinha(),
        ]);

        if (!ativo) return;

        setClientesAtivos(lista);
        if (combos.length === 1) {
          setRotuloBotaoPurrinha(`🎲 Purrinha (+${combos[0].getQtdPromocao()})`);
        } else {
          setRotuloBotaoPurrinha('🎲 Purrinha');
        }
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : 'Falha ao carregar atendimentos.';
        if (ativo) {
          Alert.alert('Erro', msg);
        }
      }
    };

    void carregar();

    return () => {
      ativo = false;
      montadoRef.current = false;
      if (timerDesfazerRef.current) {
        clearTimeout(timerDesfazerRef.current);
        timerDesfazerRef.current = null;
      }
    };
  }, [gerenciarAtendimentosUC, adicionarProdutoUC]);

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
      await gerenciarAtendimentosUC.abrirAtendimento(nomeNovoCliente);
      setNomeNovoCliente('');
      setModalNovoClienteVisivel(false);
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Não foi possível abrir o atendimento.';
      Alert.alert('Atenção', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleClicarNoCard = async (cliente: Cliente) => {
    if (processando) return;
    try {
      await atualizarClienteSelecionado(cliente.getId());
      setModalDetalhesVisivel(true);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao abrir comanda.';
      Alert.alert('Erro', msg);
    }
  };

  const handleBuscarProduto = async (termo: string) => {
    try {
      const lista = await controlarCardapioUC.buscarProdutosPorNome(termo);
      if (montadoRef.current) {
        setProdutosFiltrados(lista);
      }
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
      const combosDisponiveis = await adicionarProdutoUC.listarOpcoesPurrinha();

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

  const handleMarcarComoPago = async (cliente: Cliente) => {
    if (processando) return;
    setProcessando(true);
    try {
      await finalizarPendenciaImediatamente();

      const pedidoId = cliente.getPedido().getId();
      await finalizarContaUC.concluirPagamento(pedidoId);
      atualizarClienteRecemPago(cliente);
      await carregarDadosIniciais();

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
            if (clienteRecemPagoRef.current?.getPedido().getId() === pedidoId) {
              atualizarClienteRecemPago(null);
            }
          }
        })();
      }, 5000);
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao finalizar conta.';
      Alert.alert('Erro', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  const handleDesfazerPagamento = async () => {
    const pendente = clienteRecemPagoRef.current;
    if (!pendente || processando) return;

    setProcessando(true);
    try {
      if (timerDesfazerRef.current) {
        clearTimeout(timerDesfazerRef.current);
        timerDesfazerRef.current = null;
      }

      await finalizarContaUC.desfazerPagamento(pendente.getPedido().getId());
      atualizarClienteRecemPago(null);
      await carregarDadosIniciais();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao desfazer pagamento.';
      Alert.alert('Erro ao desfazer', msg);
    } finally {
      if (montadoRef.current) setProcessando(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.barraSuperior}>
        <Text style={styles.tituloApp}>COMANDAS</Text>
        <View style={styles.botoesTopo}>
          <TouchableOpacity
            style={styles.botaoPurrinhaTopo}
            disabled={processando}
            onPress={() => {
              void handleNavegarParaPurrinha();
            }}
          >
            <Text style={styles.textoBotaoPurrinhaTopo}>🎲 PURRINHA</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoCardapio}
            disabled={processando}
            onPress={() => {
              void handleNavegarParaCardapio();
            }}
          >
            <Text style={styles.textoBotaoCardapio}>📋 CARDÁPIO</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botaoSair}
            disabled={processando}
            onPress={handleConfirmarLogout}
            accessibilityLabel="Sair da conta"
          >
            <Text style={styles.textoBotaoSair}>SAIR</Text>
          </TouchableOpacity>
        </View>
      </View>

      {clientesAtivos.length === 0 ? (
        <View style={styles.estadoVazio}>
          <Text style={styles.iconeVazio}>🍻</Text>
          <Text style={styles.tituloVazio}>Nenhum cliente no momento</Text>
          <Text style={styles.subtituloVazio}>
            Toque no botão &quot;+&quot; abaixo para iniciar o primeiro atendimento na rua.
          </Text>
        </View>
      ) : (
        <FlatList
          data={clientesAtivos}
          keyExtractor={(item) => String(item.getId())}
          numColumns={2}
          contentContainerStyle={styles.listaCards}
          renderItem={({ item }) => (
            <CardCliente
              cliente={item}
              rotuloBotaoPurrinha={rotuloBotaoPurrinha}
              desabilitado={processando}
              aoClicarNoCard={handleClicarNoCard}
              aoMarcarComoPago={handleMarcarComoPago}
              aoPerderPurrinha={handlePerderPurrinha}
            />
          )}
        />
      )}

      {clienteRecemPago && (
        <View style={styles.barraDesfazer}>
          <Text style={styles.textoDesfazer} numberOfLines={1}>
            Conta de &quot;{clienteRecemPago.getNome()}&quot; finalizada.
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

      <Modal
        visible={modalNovoClienteVisivel}
        transparent={true}
        animationType="fade"
        onRequestClose={() => {
          if (!processando) setModalNovoClienteVisivel(false);
        }}
      >
        <KeyboardAvoidingView
          style={styles.fundoModalNovo}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.caixaModalNovo}>
            <Text style={styles.tituloModalNovo}>Novo Atendimento</Text>
            <TextInput
              style={styles.inputNomeCliente}
              placeholder="Nome do cliente (ex: João, Mesa Calçada)"
              value={nomeNovoCliente}
              onChangeText={setNomeNovoCliente}
              autoFocus={true}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleCriarCliente();
              }}
            />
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
          </View>
        </KeyboardAvoidingView>
      </Modal>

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
              const estoqueBaixo = estoque > 0 && estoque <= 5;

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
                      {semEstoque ? 'ESGOTADO' : 'EST.'}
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
        produtosCardapio={produtosFiltrados}
        aoFecharModal={() => setModalDetalhesVisivel(false)}
        aoBuscarProduto={handleBuscarProduto}
        aoAdicionarProduto={handleAdicionarProduto}
        aoAjustarQuantidadeItem={handleAjustarQuantidadeItem}
        aoRegistrarPagamentoParcial={handleRegistrarPagamentoParcial}
        aoEstornarPagamentoParcial={handleEstornarPagamentoParcial}
        aoEstornarRodadaPurrinha={handleEstornarRodadaPurrinha}
        aoMarcarPagarDepois={handleMarcarPagarDepois}
        aoDesmarcarPagarDepois={handleDesmarcarPagarDepois}
        aoFinalizarConta={handleMarcarComoPago}
      />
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
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
    elevation: 2,
  },
  tituloApp: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#212121',
  },
  botoesTopo: {
    flexDirection: 'row',
    gap: 8,
  },
  botaoPurrinhaTopo: {
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFB74D',
  },
  textoBotaoPurrinhaTopo: {
    color: '#E65100',
    fontWeight: 'bold',
    fontSize: 12,
  },
  botaoCardapio: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#2E7D32',
  },
  textoBotaoCardapio: {
    color: '#2E7D32',
    fontWeight: 'bold',
    fontSize: 12,
  },
  botaoSair: {
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#EF9A9A',
  },
  textoBotaoSair: {
    color: '#C62828',
    fontWeight: 'bold',
    fontSize: 11,
  },
  listaCards: {
    padding: 8,
    paddingBottom: 100,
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
  },
  subtituloVazio: {
    fontSize: 14,
    color: '#757575',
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
    backgroundColor: '#2E7D32',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
  },
  iconeMais: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: 'bold',
    marginTop: -2,
  },
  barraDesfazer: {
    position: 'absolute',
    bottom: 96,
    left: 16,
    right: 16,
    backgroundColor: '#323232',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 6,
  },
  textoDesfazer: {
    color: '#FFFFFF',
    fontSize: 14,
    flex: 1,
    marginRight: 12,
  },
  botaoDesfazer: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  textoBotaoDesfazer: {
    color: '#81C784',
    fontWeight: 'bold',
    fontSize: 14,
  },
  fundoModalNovo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  caixaModalNovo: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    elevation: 5,
  },
  tituloModalNovo: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#212121',
    marginBottom: 8,
  },
  subtituloModalPurrinha: {
    fontSize: 14,
    color: '#616161',
    marginBottom: 14,
  },
  botaoOpcaoCombo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFB74D',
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
    color: '#E65100',
  },
  detalheOpcaoCombo: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2E7D32',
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
    backgroundColor: '#E8F5E9',
    borderColor: '#2E7D32',
  },
  badgeEstoqueBaixo: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FB8C00',
  },
  badgeEstoqueZero: {
    backgroundColor: '#FFEBEE',
    borderColor: '#D32F2F',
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
    color: '#1B5E20',
  },
  textoEstoqueBaixo: {
    color: '#E65100',
  },
  textoEstoqueZero: {
    color: '#C62828',
  },
  inputNomeCliente: {
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 16,
    marginBottom: 20,
    marginTop: 8,
  },
  botoesModalNovo: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  botaoModal: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  botaoCancelar: {
    backgroundColor: '#EEEEEE',
  },
  textoBotaoCancelar: {
    color: '#424242',
    fontWeight: 'bold',
  },
  botaoSalvar: {
    backgroundColor: '#2E7D32',
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoSalvar: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
