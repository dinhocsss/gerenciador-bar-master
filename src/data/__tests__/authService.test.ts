import {
  ehErroSessaoExpirada,
  traduzirErroAuth,
  validarCredenciaisLogin,
} from '../supabase/authService';
import { validarConfiguracaoSupabase } from '../supabase/supabaseClient';

describe('authService — validação de login e tratamento de erros JWT', () => {
  test('valida e normaliza e-mail e rejeita credenciais vazias ou inválidas', () => {
    expect(validarCredenciaisLogin('  Dono@Bar.com  ', 'segredo123')).toEqual({
      emailLimpo: 'dono@bar.com',
      senha: 'segredo123',
    });

    expect(() => validarCredenciaisLogin('', '123456')).toThrow('e-mail válido');
    expect(() => validarCredenciaisLogin('sem-arroba', '123456')).toThrow('e-mail válido');
    expect(() => validarCredenciaisLogin('dono@bar.com', '   ')).toThrow('senha');
  });

  test('traduz erros do Supabase Auth para mensagens claras em português', () => {
    expect(traduzirErroAuth(new Error('Invalid login credentials'))).toBe(
      'E-mail ou senha inválidos.'
    );
    expect(traduzirErroAuth(new Error('Email not confirmed'))).toContain('não foi confirmado');
    expect(traduzirErroAuth(new Error('Invalid Refresh Token: Refresh Token Not Found'))).toBe(
      'Sua sessão expirou. Faça login novamente.'
    );
    expect(traduzirErroAuth(new Error('Network request failed'))).toContain(
      'Sem conexão com a internet'
    );
  });

  test('identifica corretamente erros de sessão/JWT expirados', () => {
    expect(ehErroSessaoExpirada(new Error('JWT expired'))).toBe(true);
    expect(ehErroSessaoExpirada(new Error('refresh_token_not_found'))).toBe(true);
    expect(ehErroSessaoExpirada(new Error('Invalid login credentials'))).toBe(false);
  });
});

describe('supabaseClient — validação de variáveis EXPO_PUBLIC_*', () => {
  test('aponta exatamente qual variável está faltando no .env', () => {
    expect(validarConfiguracaoSupabase('', '')).toContain(
      'EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY'
    );
    expect(validarConfiguracaoSupabase('', 'sb_publishable_123')).toContain(
      'EXPO_PUBLIC_SUPABASE_URL'
    );
    expect(validarConfiguracaoSupabase('', 'sb_publishable_123')).not.toContain(
      'EXPO_PUBLIC_SUPABASE_ANON_KEY'
    );
    expect(validarConfiguracaoSupabase('https://abc.supabase.co', '')).toContain(
      'EXPO_PUBLIC_SUPABASE_ANON_KEY'
    );
  });

  test('rejeita placeholders do .env.example e URLs sem https://', () => {
    expect(
      validarConfiguracaoSupabase('https://SEU-PROJETO.supabase.co', 'sb_publishable_123')
    ).toContain('reais no arquivo .env');
    expect(
      validarConfiguracaoSupabase('http://abc.supabase.co', 'sb_publishable_123')
    ).toContain('https://');
  });

  test('aceita URL https:// e chave anon/publishable preenchidas', () => {
    expect(
      validarConfiguracaoSupabase('https://abc.supabase.co', 'sb_publishable_real_key')
    ).toBeNull();
  });
});
