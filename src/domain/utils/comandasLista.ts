import { Cliente } from '../entities/Cliente';
import { normalizarChaveCliente } from './clienteChave';

export function ordenarClientesAlfabeticamente(clientes: readonly Cliente[]): Cliente[] {
  return [...clientes].sort((a, b) => {
    const comparacao = a
      .getNome()
      .trim()
      .localeCompare(b.getNome().trim(), 'pt-BR', { sensitivity: 'base' });
    if (comparacao !== 0) {
      return comparacao;
    }
    return a.getId() - b.getId();
  });
}

export function filtrarEOrdenarComandas(
  clientes: readonly Cliente[],
  termoBusca: string
): Cliente[] {
  const termoNormalizado = normalizarChaveCliente(termoBusca);
  const filtrados =
    termoNormalizado.length === 0
      ? clientes
      : clientes.filter((cliente) =>
          normalizarChaveCliente(cliente.getNome()).includes(termoNormalizado)
        );

  return ordenarClientesAlfabeticamente(filtrados);
}
