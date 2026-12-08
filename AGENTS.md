This is an Expo/React Native mobile application (`gerenciador-bar` — controle de comandas, cardápio/estoque, promoções por lote e placar da Purrinha). Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

No Windows PowerShell (onde `npm.ps1` / `npx.ps1` podem estar bloqueados pela `ExecutionPolicy`), use `npm.cmd` e `npx.cmd`. (Se o projeto usar bun com `bun.lock`, use `bunx`.)

```bash
npx.cmd expo install <package>        # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx.cmd expo start                    # start the dev server
npm.cmd run typecheck                 # typecheck (tsc --noEmit)
npm.cmd run lint                      # lint (expo lint)
npm.cmd test -- --watchAll=false      # unit tests (jest-expo)
npx.cmd expo-doctor                   # diagnose dependency and config issues
npx.cmd expo install --fix            # fix incompatible package versions
```

Run `typecheck`, `lint`, and `test` before declaring any task done.

## Navigation & Routing

- A navegação atual é feita por estado local (`telaAtual: 'PRINCIPAL' | 'CARDAPIO' | 'PURRINHA'`) em `App.tsx`, com injeção manual dos casos de uso via `useMemo`.
- **Não migre para Expo Router** nem crie pasta `src/app/`, a menos que o usuário solicite explicitamente essa migração.
- Ao sair de `TelaPrincipal` para outra tela, garanta que qualquer fechamento de conta pendente na janela de 5s de "Desfazer" seja arquivado antes da troca.

## Architecture & Domain Rules

O código segue 3 camadas sob `src/`:
- `src/data/`: banco SQLite local (`gerenciador_bar.db` via `expo-sqlite` com conexão singleton, `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, fila serializada de transações em `database.ts` e migração incremental via `PRAGMA user_version`) e repositórios (`ClienteRepository`, `ProdutoRepository`).
- `src/domain/`: entidades (`Cliente`, `Pedido`, `ItemPedido`, `Produto`, `RodadaPurrinha`, `PagamentoParcial`), casos de uso (`GerenciarAtendimentosUseCase`, `AdicionarProdutoClienteUseCase`, `FinalizarContaUseCase`, `ControlarCardapioEstoqueUseCase`, `GerenciarPurrinhaUseCase`), utilitários (`moeda.ts`, `datas.ts`, `placarPurrinha.ts`) e testes unitários (`src/domain/__tests__/`).
- `src/presentation/`: telas (`TelaPrincipal`, `TelaCardapio`, `TelaPurrinha`) e componentes (`CardCliente`, `ModalDetalhesCliente`), usando `react-native-safe-area-context` e `expo-status-bar`.

Regras de negócio críticas de conta única, fiado, Purrinha e promoções:
- **Conta única (Purrinha sem pagamento separado):** as derrotas de Purrinha ficam na tabela `rodadas_purrinha` (abatendo estoque atomicamente junto ao registro), mas **nunca** são pagas separadamente — o valor das rodadas compõe a conta única do cliente.
- **Pagamento parcial e "Pagar depois" (dias em atraso):** pagamentos parciais ficam na tabela `pagamentos_parciais` (vinculada a `pedidos` com `ON DELETE CASCADE`) com histórico e estorno individual. O saldo restante é `max(0, totalBruto - totalPagoParcial)`. A marcação explícita `"Pagar depois"` (`pedidos.pendurado` e `pedidos.data_pendurado`, `user_version = 4`) exibe etiqueta visual no card e nos detalhes e conta **dias em atraso** por dias de calendário locais a partir de `data_pendurado` (mantendo aviso a partir de `pedidos.data` para contas não marcadas que virarem o dia em aberto). Enquanto houver saldo restante (`> 0`), a etiqueta permanece mesmo após pagamentos parciais e só é removida ao zerar o saldo ou quitar a conta.
- **Permanência no placar da Purrinha:** ao arquivar definitivamente uma comanda fechada, as rodadas de Purrinha são quitadas e desvinculadas (`pedido_id = NULL`) para permanecerem no placar (`CONTA FECHADA`) até o dono remover o jogador ou limpar as contas fechadas.
- **Recálculo de promoções:** itens de consumo e rodadas de Purrinha **em aberto** recalculam automaticamente pelo preço/promoção atual do produto no cardápio; rodadas de contas já fechadas preservam o valor registrado (`valor_registrado`).
- **Migrações seguras:** qualquer evolução no schema do SQLite deve ser incremental via `PRAGMA user_version` e `CREATE TABLE IF NOT EXISTS`, sem `DROP TABLE` nem perda de dados existentes.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `npx.cmd eas-cli@latest <command>` (or `bunx eas-cli <command>` in Bun projects); substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx.cmd expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
