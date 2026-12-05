import { ClienteRepository } from '../../data/repositories/ClienteRepository';
import { ResumoPlacarPurrinha } from '../entities/RodadaPurrinha';
import { montarPlacarPurrinha } from '../utils/placarPurrinha';

export class GerenciarPurrinhaUseCase {
  constructor(private clienteRepo: ClienteRepository) {}

  public async listarPlacar(): Promise<ResumoPlacarPurrinha[]> {
    const [rodadas, clientesAtivos] = await Promise.all([
      this.clienteRepo.listarTodasRodadasPurrinha(),
      this.clienteRepo.listarClientesAtivos(),
    ]);

    return montarPlacarPurrinha(rodadas, clientesAtivos);
  }

  /**
   * Quita apenas as rodadas de Purrinha em aberto da comanda informada,
   * permitindo que o cliente continue bebendo e jogando sem pagar a conta total ainda.
   */
  public async pagarSomentePurrinha(pedidoId: number): Promise<number> {
    const qtdQuitadas = await this.clienteRepo.quitarPurrinhaDoPedido(pedidoId);
    if (qtdQuitadas === 0) {
      throw new Error('Não há rodadas de Purrinha pendentes para quitar nesta comanda.');
    }
    return qtdQuitadas;
  }

  public async removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void> {
    await this.clienteRepo.removerJogadorDoPlacar(chaveClienteNormalizada);
  }

  public async limparPlacarQuitados(): Promise<number> {
    return await this.clienteRepo.limparPlacarQuitados();
  }
}
