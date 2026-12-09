import type { SupabaseClient } from '@supabase/supabase-js';
import { ehErroSessaoExpirada } from './authService';

interface ErroSupabaseLike {
  message?: string;
  code?: string;
  status?: number;
  details?: string;
}

export function ehErroAutenticacaoSupabase(erro: unknown): boolean {
  if (!erro || typeof erro !== 'object') {
    return ehErroSessaoExpirada(erro);
  }

  const e = erro as ErroSupabaseLike;
  const msg = (e.message ?? '').toLowerCase();

  return (
    e.status === 401 ||
    e.code === 'PGRST301' ||
    e.code === 'PGRST302' ||
    msg.includes('sessão não autenticada') ||
    ehErroSessaoExpirada(e.message ?? '')
  );
}

export function traduzirErroSupabase(erro: unknown, fallback: string): string {
  if (!erro) return fallback;

  if (ehErroAutenticacaoSupabase(erro)) {
    return 'Sua sessão expirou. Faça login novamente.';
  }

  const e = typeof erro === 'object' ? (erro as ErroSupabaseLike) : { message: String(erro) };
  const msgOriginal = e.message?.trim() ?? '';
  const msgLower = msgOriginal.toLowerCase();

  if (
    msgLower.includes('network request failed') ||
    msgLower.includes('failed to fetch') ||
    msgLower.includes('networkerror') ||
    msgLower.includes('fetch failed')
  ) {
    return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
  }

  if (e.code === '23503') {
    return 'Este registro está vinculado a uma comanda ativa e não pode ser removido.';
  }

  if (e.code === '42501') {
    return 'Permissão negada pelo banco de dados. Faça login novamente ou verifique as políticas RLS.';
  }

  return msgOriginal || fallback;
}

/**
 * Trata erros de consultas/RPCs do Supabase, forçando limpeza local da sessão
 * quando o JWT expirar para que o App redirecione para a tela de login.
 */
export async function lancarErroSupabase(
  supabase: SupabaseClient,
  erro: unknown,
  fallback: string
): Promise<never> {
  if (ehErroAutenticacaoSupabase(erro)) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
  throw new Error(traduzirErroSupabase(erro, fallback));
}
