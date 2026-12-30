import {
  ehAmbienteDesenvolvimento,
  isAmbienteDesenvolvimento,
} from '../supabase/supabaseClient';

describe('Detecção de ambiente (EXPO_PUBLIC_APP_ENV)', () => {
  const valorOriginal = process.env.EXPO_PUBLIC_APP_ENV;

  afterEach(() => {
    if (valorOriginal === undefined) {
      delete process.env.EXPO_PUBLIC_APP_ENV;
    } else {
      process.env.EXPO_PUBLIC_APP_ENV = valorOriginal;
    }
  });

  it('retorna true apenas quando o valor é "development" (ignorando espaços e maiúsculas)', () => {
    expect(ehAmbienteDesenvolvimento('development')).toBe(true);
    expect(ehAmbienteDesenvolvimento('  DEVELOPMENT  ')).toBe(true);
    expect(ehAmbienteDesenvolvimento('Development')).toBe(true);
  });

  it('retorna false para "production", vazio, indefinido ou outros valores', () => {
    expect(ehAmbienteDesenvolvimento('production')).toBe(false);
    expect(ehAmbienteDesenvolvimento('PRODUCTION')).toBe(false);
    expect(ehAmbienteDesenvolvimento('')).toBe(false);
    expect(ehAmbienteDesenvolvimento('   ')).toBe(false);
    expect(ehAmbienteDesenvolvimento(undefined)).toBe(false);
    expect(ehAmbienteDesenvolvimento('preview')).toBe(false);
    expect(ehAmbienteDesenvolvimento('staging')).toBe(false);
  });

  it('isAmbienteDesenvolvimento lê process.env.EXPO_PUBLIC_APP_ENV diretamente', () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'development';
    expect(isAmbienteDesenvolvimento()).toBe(true);

    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    expect(isAmbienteDesenvolvimento()).toBe(false);

    delete process.env.EXPO_PUBLIC_APP_ENV;
    expect(isAmbienteDesenvolvimento()).toBe(false);
  });
});
