import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  AppState,
  ActivityIndicator,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Produto } from '../../domain/entities/Produto';
import { ControlarCardapioEstoqueUseCase } from '../../domain/usecases/ControlarCardapioEstoqueUseCase';
import {
  formatarMoeda,
  formatarValor,
  parsearDecimalSeguro,
  parsearInteiroSeguro,
} from '../../domain/utils/moeda';
import { MenuLateral, TelaApp } from '../components/MenuLateral';
import { obterProdutosEmCache, salvarProdutosEmCache } from '../state/cacheSessao';
import { colors } from '../../theme/colors';

interface TelaCardapioProps {
  controlarCardapioUC: ControlarCardapioEstoqueUseCase;
  aoNavegar: (destino: TelaApp) => void;
  aoSair: () => Promise<void>;
}

export const TelaCardapio: React.FC<TelaCardapioProps> = ({
  controlarCardapioUC,
  aoNavegar,
  aoSair,
}) => {
  const [produtos, setProdutos] = useState<Produto[]>(() => obterProdutosEmCache() ?? []);
  const [carregandoInicial, setCarregandoInicial] = useState(
    () => obterProdutosEmCache() === null
  );
  const [modalVisivel, setModalVisivel] = useState(false);
  const [produtoEditando, setProdutoEditando] = useState<Produto | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [menuVisivel, setMenuVisivel] = useState(false);
  const insets = useSafeAreaInsets();

  const [nome, setNome] = useState('');
  const [precoTexto, setPrecoTexto] = useState('');
  const [estoqueTexto, setEstoqueTexto] = useState('');
  const [qtdPromoTexto, setQtdPromoTexto] = useState('');
  const [precoPromoTexto, setPrecoPromoTexto] = useState('');

  const carregarCardapio = useCallback(async () => {
    try {
      const lista = await controlarCardapioUC.listarCardapio();
      salvarProdutosEmCache(lista);
      setProdutos(lista);
      setCarregandoInicial(false);
    } catch (erro: unknown) {
      setCarregandoInicial(false);
      const msg = erro instanceof Error ? erro.message : 'Não foi possível carregar o cardápio.';
      Alert.alert('Erro', msg);
    }
  }, [controlarCardapioUC]);

  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      try {
        const lista = await controlarCardapioUC.listarCardapio();
        if (ativo) {
          salvarProdutosEmCache(lista);
          setProdutos(lista);
        }
      } catch (erro: unknown) {
        const msg = erro instanceof Error ? erro.message : 'Não foi possível carregar o cardápio.';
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
  }, [controlarCardapioUC]);

  const handleAtualizar = async () => {
    if (atualizando) return;
    setAtualizando(true);
    try {
      await carregarCardapio();
    } finally {
      setAtualizando(false);
    }
  };

  const abrirModalNovoProduto = () => {
    setProdutoEditando(null);
    setNome('');
    setPrecoTexto('');
    setEstoqueTexto('');
    setQtdPromoTexto('');
    setPrecoPromoTexto('');
    setModalVisivel(true);
  };

  const abrirModalEditarProduto = (produto: Produto) => {
    setProdutoEditando(produto);
    setNome(produto.getNome());
    setPrecoTexto(formatarValor(produto.getPreco()));
    setEstoqueTexto(String(produto.getQuantidadeEstoque()));
    setQtdPromoTexto(
      produto.getQtdPromocao() > 0 ? String(produto.getQtdPromocao()) : ''
    );
    setPrecoPromoTexto(
      produto.getPrecoPromocao() > 0 ? formatarValor(produto.getPrecoPromocao()) : ''
    );
    setModalVisivel(true);
  };

  const handleSalvarProduto = async () => {
    if (salvando) return;

    const precoNumerico = parsearDecimalSeguro(precoTexto);
    const estoqueNumerico = parsearInteiroSeguro(estoqueTexto);

    if (Number.isNaN(precoNumerico)) {
      Alert.alert('Atenção', 'Informe um preço unitário válido (ex: 5,00).');
      return;
    }

    if (Number.isNaN(estoqueNumerico)) {
      Alert.alert('Atenção', 'Informe uma quantidade de estoque válida (número inteiro >= 0).');
      return;
    }

    const qtdPromoTrim = qtdPromoTexto.trim();
    const precoPromoTrim = precoPromoTexto.trim();

    let qtdPromoNumerica = 0;
    let precoPromoNumerico = 0;

    if (qtdPromoTrim !== '') {
      qtdPromoNumerica = parsearInteiroSeguro(qtdPromoTrim);
      if (Number.isNaN(qtdPromoNumerica)) {
        Alert.alert('Atenção', 'Informe uma quantidade válida para a promoção (ex: 3).');
        return;
      }
    }

    if (precoPromoTrim !== '') {
      precoPromoNumerico = parsearDecimalSeguro(precoPromoTrim);
      if (Number.isNaN(precoPromoNumerico)) {
        Alert.alert('Atenção', 'Informe um preço promocional válido (ex: 12,00).');
        return;
      }
    }

    setSalvando(true);
    try {
      if (produtoEditando) {
        await controlarCardapioUC.atualizarProduto(
          produtoEditando.getId(),
          nome,
          precoNumerico,
          estoqueNumerico,
          qtdPromoNumerica,
          precoPromoNumerico
        );
      } else {
        await controlarCardapioUC.cadastrarProduto(
          nome,
          precoNumerico,
          estoqueNumerico,
          qtdPromoNumerica,
          precoPromoNumerico
        );
      }

      setModalVisivel(false);
      await carregarCardapio();
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Falha ao salvar o produto.';
      Alert.alert('Erro ao salvar', msg);
    } finally {
      setSalvando(false);
    }
  };

  const handleConfirmarRemocao = (produto: Produto) => {
    Alert.alert(
      'Remover Produto',
      `Deseja remover "${produto.getNome()}" do cardápio?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            try {
              await controlarCardapioUC.removerProduto(produto.getId());
              await carregarCardapio();
            } catch {
              Alert.alert(
                'Não foi possível remover',
                'Este produto está vinculado a uma comanda ativa no momento.'
              );
            }
          },
        },
      ]
    );
  };

  const handleConfirmarLogout = () => {
    Alert.alert('Sair da Conta', 'Deseja encerrar sua sessão neste aparelho?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: async () => {
          try {
            await aoSair();
          } catch (erro: unknown) {
            const msg = erro instanceof Error ? erro.message : 'Falha ao encerrar sessão.';
            Alert.alert('Erro', msg);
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
            onPress={() => setMenuVisivel(true)}
            accessibilityLabel="Abrir menu"
            hitSlop={6}
          >
            <MaterialCommunityIcons name="menu" size={26} color={colors.onPrimary} />
          </TouchableOpacity>
          <Text style={styles.tituloTela}>Cardápio e Estoque</Text>
        </View>

        <View style={styles.botoesTopo}>
          <TouchableOpacity
            style={styles.botaoIconeTopo}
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
        telaAtual="CARDAPIO"
        aoFechar={() => setMenuVisivel(false)}
        aoNavegar={aoNavegar}
        aoSair={handleConfirmarLogout}
      />

      {carregandoInicial && produtos.length === 0 ? (
        <View style={styles.estadoCarregando}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.textoCarregando}>Carregando cardápio...</Text>
        </View>
      ) : produtos.length === 0 ? (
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
          <Text style={styles.iconeVazio}>📋</Text>
          <Text style={styles.tituloVazio}>Cardápio vazio</Text>
          <Text style={styles.subtituloVazio}>
            Toque no botão &quot;+&quot; abaixo para cadastrar bebidas e porções ou puxe para atualizar.
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          data={produtos}
          keyExtractor={(item) => String(item.getId())}
          contentContainerStyle={styles.listaProdutos}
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
            const semEstoque = item.getQuantidadeEstoque() === 0;
            return (
              <View style={styles.cardProduto}>
                <View style={styles.infoProduto}>
                  <Text style={styles.nomeProduto}>{item.getNome()}</Text>
                  <Text style={styles.precoProduto}>
                    {formatarMoeda(item.getPreco())}
                    {item.temPromocaoAtiva()
                      ? `  •  Promo: ${item.getQtdPromocao()} por ${formatarMoeda(item.getPrecoPromocao())}`
                      : ''}
                  </Text>
                  <View style={styles.linhaEstoque}>
                    <Text
                      style={[
                        styles.textoEstoque,
                        semEstoque && styles.textoEstoqueZerado,
                      ]}
                    >
                      Estoque: {item.getQuantidadeEstoque()} un.
                    </Text>
                    {semEstoque && (
                      <View style={styles.badgeEsgotado}>
                        <Text style={styles.textoBadgeEsgotado}>ESGOTADO</Text>
                      </View>
                    )}
                  </View>
                </View>

                <View style={styles.acoesProduto}>
                  <TouchableOpacity
                    style={styles.botaoEditar}
                    onPress={() => abrirModalEditarProduto(item)}
                  >
                    <Text style={styles.textoBotaoEditar}>EDITAR</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.botaoRemover}
                    onPress={() => handleConfirmarRemocao(item)}
                  >
                    <Text style={styles.textoBotaoRemover}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      <TouchableOpacity
        style={styles.botaoFlutuanteMais}
        activeOpacity={0.85}
        onPress={abrirModalNovoProduto}
      >
        <Text style={styles.iconeMais}>+</Text>
      </TouchableOpacity>

      <Modal
        visible={modalVisivel}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={() => {
          if (!salvando) setModalVisivel(false);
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
              <Text style={styles.tituloModal}>
                {produtoEditando ? 'Editar Produto / Estoque' : 'Novo Produto'}
              </Text>

              <Text style={styles.labelInput}>Nome do Produto</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex: Cracudinha 300ml"
                value={nome}
                onChangeText={setNome}
              />

              <View style={styles.linhaInputsDuplos}>
                <View style={styles.colunaInput}>
                  <Text style={styles.labelInput}>Preço Unitário (R$)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: 5,00"
                    keyboardType="decimal-pad"
                    value={precoTexto}
                    onChangeText={setPrecoTexto}
                  />
                </View>

                <View style={styles.colunaInput}>
                  <Text style={styles.labelInput}>Qtd. em Estoque</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: 48"
                    keyboardType="number-pad"
                    value={estoqueTexto}
                    onChangeText={setEstoqueTexto}
                  />
                </View>
              </View>

              <Text style={styles.labelInput}>
                Promoção por Lote (Opcional — ex: 3 por R$ 12,00)
              </Text>
              <View style={styles.linhaInputsDuplos}>
                <View style={styles.colunaInput}>
                  <TextInput
                    style={styles.input}
                    placeholder="Leve X (ex: 3)"
                    keyboardType="number-pad"
                    value={qtdPromoTexto}
                    onChangeText={setQtdPromoTexto}
                  />
                </View>

                <View style={styles.colunaInput}>
                  <TextInput
                    style={styles.input}
                    placeholder="Pague R$ (ex: 12,00)"
                    keyboardType="decimal-pad"
                    value={precoPromoTexto}
                    onChangeText={setPrecoPromoTexto}
                  />
                </View>
              </View>

              <View style={styles.botoesModal}>
                <TouchableOpacity
                  style={[styles.botaoModal, styles.botaoCancelar]}
                  disabled={salvando}
                  onPress={() => setModalVisivel(false)}
                >
                  <Text style={styles.textoBotaoCancelar}>CANCELAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.botaoModal,
                    styles.botaoSalvar,
                    salvando && styles.botaoDesabilitado,
                  ]}
                  disabled={salvando}
                  onPress={handleSalvarProduto}
                >
                  <Text style={styles.textoBotaoSalvar}>
                    {salvando ? 'SALVANDO...' : 'SALVAR'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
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
  listaProdutos: {
    padding: 12,
    paddingBottom: 90,
  },
  cardProduto: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 1,
  },
  infoProduto: {
    flex: 1,
    marginRight: 12,
  },
  nomeProduto: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  precoProduto: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.success,
    marginTop: 2,
  },
  linhaEstoque: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  textoEstoque: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  textoEstoqueZerado: {
    color: colors.danger,
    fontWeight: 'bold',
  },
  badgeEsgotado: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  textoBadgeEsgotado: {
    color: colors.danger,
    fontSize: 10,
    fontWeight: 'bold',
  },
  acoesProduto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  botaoEditar: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  textoBotaoEditar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
    fontSize: 12,
  },
  botaoRemover: {
    backgroundColor: colors.dangerSoft,
    width: 34,
    height: 34,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  textoBotaoRemover: {
    color: colors.danger,
    fontWeight: 'bold',
    fontSize: 14,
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
    marginBottom: 16,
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
    marginBottom: 14,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  linhaInputsDuplos: {
    flexDirection: 'row',
    gap: 12,
  },
  colunaInput: {
    flex: 1,
  },
  botoesModal: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8,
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
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoSalvar: {
    color: colors.onPrimary,
    fontWeight: 'bold',
  },
});
