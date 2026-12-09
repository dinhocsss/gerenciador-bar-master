import { IClienteRepository } from '../repositories/IClienteRepository';
import { ResumoPlacarPurrinha } from '../entities/RodadaPurrinha';
import { montarPlacarPurrinha } from '../utils/placarPurrinha';

export class GerenciarPurrinhaUseCase {
  constructor(private clienteRepo: IClienteRepository) {}

  public async listarPlacar(): Promise<ResumoPlacarPurrinha[]> {
    const [rodadas, clientesAtivos] = await Promise.all([
      this.clienteRepo.listarTodasRodadasPurrinha(),
      this.clienteRepo.listarClientesAtivos(),
    ]);

    return montarPlacarPurrinha(rodadas, clientesAtivos);
  }

  public async removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void> {
    await this.clienteRepo.removerJogadorDoPlacar(chaveClienteNormalizada);
  }

  public async limparPlacarContasFechadas(): Promise<number> {
    return await this.clienteRepo.limparPlacarContasFechadas();
  }
}
