import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export interface SecureStoreLike {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

export interface SupabaseStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

const TAMANHO_CHUNK_PADRAO = 1800;

function chaveContagemChunks(key: string): string {
  return `${key}__chunks`;
}

function chaveChunk(key: string, indice: number): string {
  return `${key}__chunk_${indice}`;
}

async function lerContagemChunks(store: SecureStoreLike, key: string): Promise<number> {
  const bruto = await store.getItemAsync(chaveContagemChunks(key));
  if (!bruto) return 0;
  const total = Number.parseInt(bruto, 10);
  return Number.isInteger(total) && total > 0 ? total : 0;
}

/**
 * Cria um adapter de storage seguro com chunking automático para contornar o limite
 * de ~2048 bytes por chave do expo-secure-store (Keychain/Keystore nativos).
 */
export function criarSecureStorageAdapter(
  store: SecureStoreLike,
  tamanhoChunk: number = TAMANHO_CHUNK_PADRAO
): SupabaseStorageAdapter {
  return {
    async getItem(key: string): Promise<string | null> {
      const totalChunks = await lerContagemChunks(store, key);
      if (totalChunks > 0) {
        const partes: string[] = [];
        for (let i = 0; i < totalChunks; i++) {
          const parte = await store.getItemAsync(chaveChunk(key, i));
          if (parte === null) {
            return null;
          }
          partes.push(parte);
        }
        return partes.join('');
      }

      return await store.getItemAsync(key);
    },

    async setItem(key: string, value: string): Promise<void> {
      const chunksAnteriores = await lerContagemChunks(store, key);

      if (value.length <= tamanhoChunk) {
        await store.setItemAsync(key, value);

        if (chunksAnteriores > 0) {
          for (let i = 0; i < chunksAnteriores; i++) {
            await store.deleteItemAsync(chaveChunk(key, i));
          }
          await store.deleteItemAsync(chaveContagemChunks(key));
        }
        return;
      }

      const totalNovosChunks = Math.ceil(value.length / tamanhoChunk);
      for (let i = 0; i < totalNovosChunks; i++) {
        const inicio = i * tamanhoChunk;
        const pedaco = value.slice(inicio, inicio + tamanhoChunk);
        await store.setItemAsync(chaveChunk(key, i), pedaco);
      }

      await store.setItemAsync(chaveContagemChunks(key), String(totalNovosChunks));

      // Remove chave direta antiga e eventuais chunks excedentes de uma gravação anterior
      await store.deleteItemAsync(key);
      for (let i = totalNovosChunks; i < chunksAnteriores; i++) {
        await store.deleteItemAsync(chaveChunk(key, i));
      }
    },

    async removeItem(key: string): Promise<void> {
      const totalChunks = await lerContagemChunks(store, key);
      for (let i = 0; i < totalChunks; i++) {
        await store.deleteItemAsync(chaveChunk(key, i));
      }
      if (totalChunks > 0) {
        await store.deleteItemAsync(chaveContagemChunks(key));
      }
      await store.deleteItemAsync(key);
    },
  };
}

const nativeSecureStore: SecureStoreLike = {
  getItemAsync: async (key: string) => {
    if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  },
  setItemAsync: async (key: string, value: string) => {
    if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  deleteItemAsync: async (key: string) => {
    if (Platform.OS === 'web' && typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const expoSecureStorage: SupabaseStorageAdapter =
  criarSecureStorageAdapter(nativeSecureStore);
