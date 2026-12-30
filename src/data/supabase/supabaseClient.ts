import 'react-native-url-polyfill/auto';
import { AppState } from 'react-native';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { expoSecureStorage } from './secureStorage';

export interface ConfiguracaoSupabase {
  url: string;
  anonKey: string;
  configurado: boolean;
  erroConfiguracao: string | null;
}

export function validarConfiguracaoSupabase(url: string, anonKey: string): string | null {
  const faltando: string[] = [];
  if (!url) {
    faltando.push('EXPO_PUBLIC_SUPABASE_URL');
  }
  if (!anonKey) {
    faltando.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
  }

  if (faltando.length > 0) {
    return `Variável(is) não carregada(s) do .env: ${faltando.join(' e ')}. Salve o .env na raiz e reinicie com "npx.cmd expo start --clear".`;
  }

  if (
    url.includes('SEU-PROJETO') ||
    anonKey.includes('sua-chave-anon') ||
    !url.startsWith('https://')
  ) {
    return 'Preencha EXPO_PUBLIC_SUPABASE_URL (https://...) e EXPO_PUBLIC_SUPABASE_ANON_KEY reais no arquivo .env e reinicie com "npx.cmd expo start --clear".';
  }

  return null;
}

/**
 * Usa acesso estático direto a process.env.EXPO_PUBLIC_* (requisito do Metro/Expo)
 * sem optional chaining direto sobre a expressão.
 */
export function lerConfiguracaoSupabase(): ConfiguracaoSupabase {
  const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const rawAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const anonKey = typeof rawAnonKey === 'string' ? rawAnonKey.trim() : '';
  const erroConfiguracao = validarConfiguracaoSupabase(url, anonKey);

  return {
    url,
    anonKey,
    configurado: erroConfiguracao === null,
    erroConfiguracao,
  };
}

export function ehAmbienteDesenvolvimento(rawEnv?: string): boolean {
  return typeof rawEnv === 'string' && rawEnv.trim().toLowerCase() === 'development';
}

/**
 * Usa acesso estático direto a process.env.EXPO_PUBLIC_APP_ENV (requisito do Metro/Expo).
 * Retorna true apenas quando configurado explicitamente como "development".
 */
export function isAmbienteDesenvolvimento(): boolean {
  const rawEnv = process.env.EXPO_PUBLIC_APP_ENV;
  return ehAmbienteDesenvolvimento(rawEnv);
}

let clienteSingleton: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  const config = lerConfiguracaoSupabase();
  if (!config.configurado) {
    throw new Error(config.erroConfiguracao ?? 'Supabase não configurado.');
  }

  if (!clienteSingleton) {
    clienteSingleton = createClient(config.url, config.anonKey, {
      auth: {
        storage: expoSecureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }

  return clienteSingleton;
}

/**
 * Mantém a renovação automática do JWT sincronizada com o ciclo de vida do app
 * (ativa em primeiro plano, pausada em segundo plano).
 */
export function registrarAutoRefreshAppState(): () => void {
  const config = lerConfiguracaoSupabase();
  if (!config.configurado) {
    return () => undefined;
  }

  const client = getSupabaseClient();
  void client.auth.startAutoRefresh();

  const subscription = AppState.addEventListener('change', (estado) => {
    if (estado === 'active') {
      void client.auth.startAutoRefresh();
    } else {
      void client.auth.stopAutoRefresh();
    }
  });

  return () => {
    subscription.remove();
    void client.auth.stopAutoRefresh();
  };
}
