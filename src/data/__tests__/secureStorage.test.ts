import { criarSecureStorageAdapter, SecureStoreLike } from '../supabase/secureStorage';

function criarStoreEmMemoria(limiteBytes: number = 2048): {
  store: SecureStoreLike;
  mapa: Map<string, string>;
} {
  const mapa = new Map<string, string>();
  const store: SecureStoreLike = {
    getItemAsync: async (key: string) => mapa.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      if (value.length > limiteBytes) {
        throw new Error(`Valor excede limite de ${limiteBytes} bytes do SecureStore.`);
      }
      mapa.set(key, value);
    },
    deleteItemAsync: async (key: string) => {
      mapa.delete(key);
    },
  };
  return { store, mapa };
}

describe('expoSecureStorage — persistência segura com chunking', () => {
  test('grava, lê e remove valores pequenos diretamente sem criar chunks', async () => {
    const { store, mapa } = criarStoreEmMemoria();
    const adapter = criarSecureStorageAdapter(store, 1800);

    await adapter.setItem('sb-auth-token', 'token-curto');
    expect(mapa.get('sb-auth-token')).toBe('token-curto');
    expect(mapa.has('sb-auth-token__chunks')).toBe(false);
    expect(await adapter.getItem('sb-auth-token')).toBe('token-curto');

    await adapter.removeItem('sb-auth-token');
    expect(await adapter.getItem('sb-auth-token')).toBeNull();
    expect(mapa.size).toBe(0);
  });

  test('divide sessões JWT maiores que 2048 bytes em chunks e reconstrói integralmente', async () => {
    const { store, mapa } = criarStoreEmMemoria(2048);
    const adapter = criarSecureStorageAdapter(store, 1800);

    const sessaoGrande = JSON.stringify({
      access_token: 'a'.repeat(2100),
      refresh_token: 'r'.repeat(800),
      user: { id: 'user-123', email: 'dono@bar.com' },
    });
    expect(sessaoGrande.length).toBeGreaterThan(2048);

    await adapter.setItem('sb-auth-token', sessaoGrande);
    expect(mapa.get('sb-auth-token__chunks')).toBe('2');
    expect(mapa.has('sb-auth-token')).toBe(false);
    expect(await adapter.getItem('sb-auth-token')).toBe(sessaoGrande);

    // Sobrescrever com valor curto limpa todos os chunks antigos
    await adapter.setItem('sb-auth-token', 'curto');
    expect(mapa.size).toBe(1);
    expect(await adapter.getItem('sb-auth-token')).toBe('curto');
  });

  test('remove todos os chunks ao fazer logout e retorna null se algum chunk estiver corrompido', async () => {
    const { store, mapa } = criarStoreEmMemoria(2048);
    const adapter = criarSecureStorageAdapter(store, 100);

    const payload = 'x'.repeat(250);
    await adapter.setItem('sb-session', payload);
    expect(mapa.get('sb-session__chunks')).toBe('3');

    // Simula chunk ausente -> retorna null em vez de JSON truncado
    mapa.delete('sb-session__chunk_1');
    expect(await adapter.getItem('sb-session')).toBeNull();

    // removeItem limpa o restante
    await adapter.removeItem('sb-session');
    expect(mapa.size).toBe(0);
  });
});
