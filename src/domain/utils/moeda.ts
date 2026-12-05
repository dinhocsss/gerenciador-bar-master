/**
 * Utilitários de precisão monetária (em centavos) e parsing numérico seguro.
 */

export function arredondarMoeda(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  const arredondado = Math.round((valor + Number.EPSILON) * 100) / 100;
  return Object.is(arredondado, -0) ? 0 : arredondado;
}

export function formatarValor(valor: number): string {
  return arredondarMoeda(valor).toFixed(2).replace('.', ',');
}

export function formatarMoeda(valor: number): string {
  return `R$ ${formatarValor(valor)}`;
}

export function parsearDecimalSeguro(texto: string): number {
  const limpo = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(limpo)) {
    return Number.NaN;
  }
  const valor = Number(limpo);
  return Number.isFinite(valor) ? arredondarMoeda(valor) : Number.NaN;
}

export function parsearInteiroSeguro(texto: string): number {
  const limpo = texto.trim();
  if (!/^\d+$/.test(limpo)) {
    return Number.NaN;
  }
  const valor = Number.parseInt(limpo, 10);
  return Number.isSafeInteger(valor) ? valor : Number.NaN;
}
