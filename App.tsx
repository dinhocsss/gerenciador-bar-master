import React, { useEffect, useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { inicializarBancoDeDados } from './src/data/database/database';
import { ClienteRepository } from './src/data/repositories/ClienteRepository';
import { ProdutoRepository } from './src/data/repositories/ProdutoRepository';

import { GerenciarAtendimentosUseCase } from './src/domain/usecases/GerenciarAtendimentosUseCase';
import { AdicionarProdutoClienteUseCase } from './src/domain/usecases/AdicionarProdutoClienteUseCase';
import { FinalizarContaUseCase } from './src/domain/usecases/FinalizarContaUseCase';
import { ControlarCardapioEstoqueUseCase } from './src/domain/usecases/ControlarCardapioEstoqueUseCase';
import { GerenciarPurrinhaUseCase } from './src/domain/usecases/GerenciarPurrinhaUseCase';

import { TelaPrincipal } from './src/presentation/screens/TelaPrincipal';
import { TelaCardapio } from './src/presentation/screens/TelaCardapio';
import { TelaPurrinha } from './src/presentation/screens/TelaPurrinha';

export default function App() {
  const [bancoPronto, setBancoPronto] = useState(false);
  const [erroInicializacao, setErroInicializacao] = useState<string | null>(null);
  const [telaAtual, setTelaAtual] = useState<'PRINCIPAL' | 'CARDAPIO' | 'PURRINHA'>('PRINCIPAL');

  const dependencias = useMemo(() => {
    const clienteRepo = new ClienteRepository();
    const produtoRepo = new ProdutoRepository();

    return {
      gerenciarAtendimentosUC: new GerenciarAtendimentosUseCase(clienteRepo),
      adicionarProdutoUC: new AdicionarProdutoClienteUseCase(clienteRepo, produtoRepo),
      finalizarContaUC: new FinalizarContaUseCase(clienteRepo),
      controlarCardapioUC: new ControlarCardapioEstoqueUseCase(produtoRepo),
      gerenciarPurrinhaUC: new GerenciarPurrinhaUseCase(clienteRepo),
    };
  }, []);

  useEffect(() => {
    const prepararSistema = async () => {
      try {
        await inicializarBancoDeDados();
        setBancoPronto(true);
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Falha ao iniciar o banco de dados SQLite.';
        setErroInicializacao(msg);
      }
    };

    void prepararSistema();
  }, []);

  if (erroInicializacao) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerCentralizado}>
          <Text style={styles.textoErro}>Erro Crítico: {erroInicializacao}</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!bancoPronto) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerCentralizado}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.textoCarregando}>Iniciando banco de dados local...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" />

        {telaAtual === 'PRINCIPAL' && (
          <TelaPrincipal
            gerenciarAtendimentosUC={dependencias.gerenciarAtendimentosUC}
            adicionarProdutoUC={dependencias.adicionarProdutoUC}
            finalizarContaUC={dependencias.finalizarContaUC}
            controlarCardapioUC={dependencias.controlarCardapioUC}
            gerenciarPurrinhaUC={dependencias.gerenciarPurrinhaUC}
            aoIrParaCardapio={() => setTelaAtual('CARDAPIO')}
            aoIrParaPurrinha={() => setTelaAtual('PURRINHA')}
          />
        )}

        {telaAtual === 'CARDAPIO' && (
          <TelaCardapio
            controlarCardapioUC={dependencias.controlarCardapioUC}
            aoVoltar={() => setTelaAtual('PRINCIPAL')}
          />
        )}

        {telaAtual === 'PURRINHA' && (
          <TelaPurrinha
            gerenciarPurrinhaUC={dependencias.gerenciarPurrinhaUC}
            aoVoltar={() => setTelaAtual('PRINCIPAL')}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  containerCentralizado: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    padding: 24,
  },
  textoCarregando: {
    marginTop: 12,
    fontSize: 15,
    color: '#616161',
  },
  textoErro: {
    fontSize: 16,
    color: '#D32F2F',
    textAlign: 'center',
    fontWeight: 'bold',
  },
});
