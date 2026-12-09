import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabaseClient';

export interface ResultadoSessaoInicial {
  session: Session | null;
  sessaoExpirada: boolean;
}

export function validarCredenciaisLogin(
  email: string,
  senha: string
): { emailLimpo: string; senha: string } {
  const emailLimpo = email.trim().toLowerCase();
  if (!emailLimpo || !emailLimpo.includes('@')) {
    throw new Error('Informe um e-mail válido.');
  }
  if (!senha || senha.trim().length === 0) {
    throw new Error('Informe a sua senha.');
  }
  return { emailLimpo, senha };
}

export function ehErroSessaoExpirada(erro: unknown): boolean {
  const msg = (erro instanceof Error ? erro.message : String(erro ?? '')).toLowerCase();
  return (
    msg.includes('refresh token') ||
    msg.includes('refresh_token') ||
    msg.includes('jwt expired') ||
    msg.includes('session_not_found') ||
    msg.includes('invalid jwt') ||
    msg.includes('session expired')
  );
}

export function traduzirErroAuth(erro: unknown): string {
  const msgOriginal = erro instanceof Error ? erro.message : String(erro ?? '');
  const msg = msgOriginal.toLowerCase();

  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'E-mail ou senha inválidos.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Este e-mail ainda não foi confirmado no painel do Supabase.';
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (ehErroSessaoExpirada(erro)) {
    return 'Sua sessão expirou. Faça login novamente.';
  }
  if (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  ) {
    return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
  }

  return msgOriginal || 'Não foi possível concluir a autenticação.';
}

export async function obterSessaoInicial(): Promise<ResultadoSessaoInicial> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    const expirada = ehErroSessaoExpirada(error);
    if (expirada) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return { session: null, sessaoExpirada: true };
    }
    throw new Error(traduzirErroAuth(error));
  }

  return { session: data.session, sessaoExpirada: false };
}

export async function fazerLogin(email: string, senha: string): Promise<Session> {
  const { emailLimpo } = validarCredenciaisLogin(email, senha);
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: emailLimpo,
    password: senha,
  });

  if (error || !data.session) {
    throw new Error(traduzirErroAuth(error ?? new Error('Falha ao iniciar sessão.')));
  }

  return data.session;
}

export async function fazerLogout(): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    // Mesmo em caso de erro remoto (ex: sem rede), garante remoção local da sessão
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}
