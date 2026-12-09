import React, { useEffect, useState, useMemo, useRef } from 'react';
import { StyleSheet, Text, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';

import { inicializarBancoDeDados } from './src/data/database/database';
import { ClienteRepository } from './src/data/repositories/ClienteRepository';
import { ProdutoRepository } from './src/data/repositories/ProdutoRepository';
import {
  getSupabaseClient,
  lerConfiguracaoSupabase,
  registrarAutoRefreshAppState,
} from './src/data/supabase/supabaseClient';
import { fazerLogout, obterSessaoInicial } from './src/data/supabase/authService';

import { GerenciarAtendimentosUseCase } from './src/domain/usecases/GerenciarAtendimentosUseCase';
import { AdicionarProdutoClienteUseCase } from './src/domain/usecases/AdicionarProdutoClienteUseCase';
import { FinalizarContaUseCase } from './src/domain/usecases/FinalizarContaUseCase';
import { ControlarCardapioEstoqueUseCase } from './src/domain/usecases/ControlarCardapioEstoqueUseCase';
import { GerenciarPurrinhaUseCase } from './src/domain/usecases/GerenciarPurrinhaUseCase';

import { TelaLogin } from './src/presentation/screens/TelaLogin';
import { TelaPrincipal } from './src/presentation/screens/TelaPrincipal';
import { TelaCardapio } from './src/presentation/screens/TelaCardapio';
import { TelaPurrinha } from './src/presentation/screens/TelaPurrinha';

export default function App() {
  const configSupabase = lerConfiguracaoSupabase();
  const [sessao, setSessao] = useState<Session | null>(null);
  const [carregandoSessao, setCarregandoSessao] = useState(configSupabase.configurado);
  const [avisoSessao, setAvisoSessao] = useState<string | null>(null);

  const [bancoPronto, setBancoPronto] = useState(false);
  const [erroInicializacao, setErroInicializacao] = useState<string | null>(null);
  const [telaAtual, setTelaAtual] = useState<'PRINCIPAL' | 'CARDAPIO' | 'PURRINHA'>('PRINCIPAL');

  const estavaAutenticadoRef = useRef(false);
  const logoutManualRef = useRef(false);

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
    let ativo = true;
    const prepararSistema = async () => {
      try {
        await inicializarBancoDeDados();
        if (ativo) {
          setBancoPronto(true);
        }
      } catch (erro: unknown) {
        const msg =
          erro instanceof Error ? erro.message : 'Falha ao iniciar o banco de dados SQLite.';
        if (ativo) {
          setErroInicializacao(msg);
        }
      }
    };

    void prepararSistema();
    return () => {
      ativo = false;
    };
  }, []);

  useEffect(() => {
    const configAtual = lerConfiguracaoSupabase();
    if (!configAtual.configurado) {
      return;
    }

    let ativo = true;
    const cancelarAutoRefresh = registrarAutoRefreshAppState();
    const supabase = getSupabaseClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      if (!ativo) return;

      if (novaSessao) {
        estavaAutenticadoRef.current = true;
        logoutManualRef.current = false;
        setSessao(novaSessao);
        setAvisoSessao(null);
      } else {
        if (estavaAutenticadoRef.current && !logoutManualRef.current) {
          setAvisoSessao('Sua sessão expirou. Faça login novamente.');
        }
        estavaAutenticadoRef.current = false;
        logoutManualRef.current = false;
        setSessao(null);
        setTelaAtual('PRINCIPAL');
      }
    });

    const restaurarSessao = async () => {
      try {
        const resultado = await obterSessaoInicial();
        if (!ativo) return;

        if (resultado.sessaoExpirada) {
          setAvisoSessao('Sua sessão expirou. Faça login novamente.');
        }
        if (resultado.session) {
          estavaAutenticadoRef.current = true;
          setSessao(resultado.session);
        }
      } catch (erro: unknown) {
        if (!ativo) return;
        const msg = erro instanceof Error ? erro.message : 'Não foi possível validar sua sessão.';
        setAvisoSessao(msg);
      } finally {
        if (ativo) {
          setCarregandoSessao(false);
        }
      }
    };

    void restaurarSessao();

    return () => {
      ativo = false;
      subscription.unsubscribe();
      cancelarAutoRefresh();
    };
  }, []);

  const handleSair = async () => {
    logoutManualRef.current = true;
    await fazerLogout();
  };

  if (erroInicializacao) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerCentralizado}>
          <Text style={styles.textoErro}>Erro Crítico: {erroInicializacao}</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (carregandoSessao || !bancoPronto) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerCentralizado}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.textoCarregando}>
            {carregandoSessao ? 'Verificando sessão...' : 'Iniciando banco de dados local...'}
          </Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!sessao) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
          <StatusBar style="dark" />
          <TelaLogin
            avisoSessao={avisoSessao}
            erroConfiguracao={configSupabase.erroConfiguracao}
            aoLimparAvisoSessao={() => setAvisoSessao(null)}
          />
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
            aoIrParaCardapio={() => setTelaAtual('CARDAPIO')}
            aoIrParaPurrinha={() => setTelaAtual('PURRINHA')}
            aoSair={handleSair}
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
