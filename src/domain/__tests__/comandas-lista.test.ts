import { Cliente } from '../entities/Cliente';
import { Pedido } from '../entities/Pedido';
import {
  filtrarEOrdenarComandas,
  ordenarClientesAlfabeticamente,
} from '../utils/comandasLista';

function criarClienteTeste(id: number, nome: string): Cliente {
  const pedido = new Pedido(id * 10, new Date('2026-12-28T15:00:00.000Z'), false, []);
  return new Cliente(id, nome, pedido);
}

describe('Comandas — ordenação alfabética A–Z e busca por nome', () => {
  it('ordena clientes de A–Z em português ignorando maiúsculas, minúsculas e acentos sem mutar o array original', () => {
    const listaOriginal = [
      criarClienteTeste(1, 'Zeca'),
      criarClienteTeste(2, 'ana'),
      criarClienteTeste(3, 'Ágata'),
      criarClienteTeste(4, 'Érica'),
      criarClienteTeste(5, 'elton'),
      criarClienteTeste(6, 'Bruno'),
      criarClienteTeste(7, 'João'),
      criarClienteTeste(8, 'jose'),
    ];
    const ordemOriginalNomes = listaOriginal.map((c) => c.getNome());

    const ordenada = ordenarClientesAlfabeticamente(listaOriginal);

    expect(ordenada.map((c) => c.getNome())).toEqual([
      'Ágata',
      'ana',
      'Bruno',
      'elton',
      'Érica',
      'João',
      'jose',
      'Zeca',
    ]);
    expect(listaOriginal.map((c) => c.getNome())).toEqual(ordemOriginalNomes);
  });

  it('usa o ID como desempate determinístico quando os nomes são equivalentes', () => {
    const lista = [
      criarClienteTeste(9, 'joao'),
      criarClienteTeste(3, 'João'),
      criarClienteTeste(5, 'JOAO'),
    ];

    const ordenada = ordenarClientesAlfabeticamente(lista);
    expect(ordenada.map((c) => c.getId())).toEqual([3, 5, 9]);
  });

  it('filtra comandas ignorando acentos, maiúsculas/minúsculas e espaços extras, mantendo A–Z', () => {
    const clientes = [
      criarClienteTeste(1, 'Zeca'),
      criarClienteTeste(2, 'João Silva'),
      criarClienteTeste(3, 'Ágata Souza'),
      criarClienteTeste(4, 'Maria Clara'),
      criarClienteTeste(5, 'Márcio Lima'),
      criarClienteTeste(6, 'JOAO PEDRO'),
    ];

    expect(filtrarEOrdenarComandas(clientes, 'joao').map((c) => c.getNome())).toEqual([
      'JOAO PEDRO',
      'João Silva',
    ]);

    expect(filtrarEOrdenarComandas(clientes, '  AGATA  ').map((c) => c.getNome())).toEqual([
      'Ágata Souza',
    ]);

    expect(filtrarEOrdenarComandas(clientes, '  mar  ').map((c) => c.getNome())).toEqual([
      'Márcio Lima',
      'Maria Clara',
    ]);
  });

  it('retorna toda a lista ordenada A–Z quando a busca está vazia ou só com espaços', () => {
    const clientes = [
      criarClienteTeste(1, 'Carlos'),
      criarClienteTeste(2, 'Amanda'),
      criarClienteTeste(3, 'Beatriz'),
    ];

    expect(filtrarEOrdenarComandas(clientes, '').map((c) => c.getNome())).toEqual([
      'Amanda',
      'Beatriz',
      'Carlos',
    ]);
    expect(filtrarEOrdenarComandas(clientes, '   ').map((c) => c.getNome())).toEqual([
      'Amanda',
      'Beatriz',
      'Carlos',
    ]);
  });

  it('retorna lista vazia quando nenhum cliente corresponde ao termo pesquisado', () => {
    const clientes = [
      criarClienteTeste(1, 'Gustavo'),
      criarClienteTeste(2, 'Pedro'),
    ];

    expect(filtrarEOrdenarComandas(clientes, 'Fernanda')).toEqual([]);
  });
});
