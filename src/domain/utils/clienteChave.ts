/**
 * Normaliza o nome do cliente removendo acentos, espaços excedentes e caixa alta,
 * espelhando exatamente `public.fn_normalizar_chave_cliente` no PostgreSQL.
 */
export function normalizarChaveCliente(nome: string): string {
  return nome
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}
