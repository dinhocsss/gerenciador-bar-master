import React, { useEffect, useState, useMemo, useRef } from 'react';
import { StyleSheet, Text, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';

import { SupabaseClienteRepository } from './src/data/supabase/SupabaseClienteRepository';
import { SupabaseCreditoRepository } from './src/data/supabase/SupabaseCreditoRepository';
import { SupabaseProdutoRepository } from './src/data/supabase/SupabaseProdutoRepository';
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
import { GerenciarCreditosUseCase } from './src/domain/usecases/GerenciarCreditosUseCase';

import { TelaLogin } from './src/presentation/screens/TelaLogin';
import { TelaPrincipal } from './src/presentation/screens/TelaPrincipal';
import { TelaCardapio } from './src/presentation/screens/TelaCardapio';
import { TelaPurrinha } from './src/presentation/screens/TelaPurrinha';
import { TelaCreditos } from './src/presentation/screens/TelaCreditos';
import { TelaApp } from './src/presentation/components/MenuLateral';
import { SeloAmbienteDev } from './src/presentation/components/SeloAmbienteDev';
import { limparCacheSessao } from './src/presentation/state/cacheSessao';
import { colors } from './src/theme/colors';

export default function App() {
  const configSupabase = lerConfiguracaoSupabase();
  const [sessao, setSessao] = useState<Session | null>(null);
  const [carregandoSessao, setCarregandoSessao] = useState(configSupabase.configurado);
  const [avisoSessao, setAvisoSessao] = useState<string | null>(null);

  const [telaAtual, setTelaAtual] = useState<TelaApp>('PRINCIPAL');

  const estavaAutenticadoRef = useRef(false);
  const logoutManualRef = useRef(false);

  const dependencias = useMemo(() => {
    const clienteRepo = new SupabaseClienteRepository();
    const produtoRepo = new SupabaseProdutoRepository();
    const creditoRepo = new SupabaseCreditoRepository();

    return {
      clienteRepo,
      gerenciarAtendimentosUC: new GerenciarAtendimentosUseCase(clienteRepo),
      adicionarProdutoUC: new AdicionarProdutoClienteUseCase(clienteRepo, produtoRepo),
      finalizarContaUC: new FinalizarContaUseCase(clienteRepo),
      controlarCardapioUC: new ControlarCardapioEstoqueUseCase(produtoRepo),
      gerenciarPurrinhaUC: new GerenciarPurrinhaUseCase(clienteRepo),
      gerenciarCreditosUC: new GerenciarCreditosUseCase(creditoRepo),
    };
  }, []);

  useEffect(() => {
    if (!sessao) return;

    void dependencias.clienteRepo.limparPedidosPendentesArquivamento().catch(() => undefined);
  }, [sessao, dependencias]);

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
        limparCacheSessao();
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
    limparCacheSessao();
    await fazerLogout();
  };

  if (carregandoSessao) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerCentralizado}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.textoCarregando}>Verificando sessão...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!sessao) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.containerLogin} edges={['top', 'left', 'right', 'bottom']}>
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
      <SafeAreaView style={styles.containerTopoApp} edges={['top']}>
        <StatusBar style="dark" />
        <SeloAmbienteDev variante="faixa" />
        <SafeAreaView style={styles.containerConteudoApp} edges={['left', 'right', 'bottom']}>
          {telaAtual === 'PRINCIPAL' && (
            <TelaPrincipal
              gerenciarAtendimentosUC={dependencias.gerenciarAtendimentosUC}
              adicionarProdutoUC={dependencias.adicionarProdutoUC}
              finalizarContaUC={dependencias.finalizarContaUC}
              controlarCardapioUC={dependencias.controlarCardapioUC}
              gerenciarCreditosUC={dependencias.gerenciarCreditosUC}
              aoIrParaCardapio={() => setTelaAtual('CARDAPIO')}
              aoIrParaPurrinha={() => setTelaAtual('PURRINHA')}
              aoIrParaCreditos={() => setTelaAtual('CREDITOS')}
              aoSair={handleSair}
            />
          )}

          {telaAtual === 'CARDAPIO' && (
            <TelaCardapio
              controlarCardapioUC={dependencias.controlarCardapioUC}
              aoNavegar={(destino) => setTelaAtual(destino)}
              aoSair={handleSair}
            />
          )}

          {telaAtual === 'PURRINHA' && (
            <TelaPurrinha
              gerenciarPurrinhaUC={dependencias.gerenciarPurrinhaUC}
              aoNavegar={(destino) => setTelaAtual(destino)}
              aoSair={handleSair}
            />
          )}

          {telaAtual === 'CREDITOS' && (
            <TelaCreditos
              gerenciarCreditosUC={dependencias.gerenciarCreditosUC}
              controlarCardapioUC={dependencias.controlarCardapioUC}
              aoNavegar={(destino) => setTelaAtual(destino)}
              aoSair={handleSair}
            />
          )}
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  containerLogin: {
    flex: 1,
    backgroundColor: colors.background,
  },
  containerTopoApp: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  containerConteudoApp: {
    flex: 1,
    backgroundColor: colors.background,
  },
  containerCentralizado: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: 24,
  },
  textoCarregando: {
    marginTop: 12,
    fontSize: 15,
    color: colors.textSecondary,
  },
});
