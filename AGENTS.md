This is an Expo/React Native mobile application (`Amarelo` / `gerenciador-bar` — controle de comandas, cardápio/estoque, promoções por lote, fiado e placar da Purrinha). Prioritize mobile-first patterns, performance, and cross-platform compatibility.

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

- A navegação atual é feita por estado local (`telaAtual: 'PRINCIPAL' | 'CARDAPIO' | 'PURRINHA'`) em `App.tsx`, com proteção de sessão JWT (`TelaLogin` enquanto `!sessao`) e injeção manual dos casos de uso via `useMemo`.
- **Não migre para Expo Router** nem crie pasta `src/app/`, a menos que o usuário solicite explicitamente essa migração.
- Ao sair de `TelaPrincipal` para outra tela ou ao fazer logout, garanta que qualquer fechamento de conta pendente na janela de 5s de "Desfazer" seja arquivado antes da troca.

## Architecture & Domain Rules

O código segue 3 camadas sob `src/` (além do tema central em `src/theme/colors.ts` e scripts SQL em `supabase/`):
- `src/data/`:
  - `src/data/supabase/`: camada ativa de autenticação e persistência no **Supabase** (Free Tier): `supabaseClient.ts` (leitura estática de `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY`, nunca `service_role`), `secureStorage.ts` (persistência JWT criptografada em `expo-secure-store` com chunking de 1800 caracteres), `authService.ts`, `supabaseError.ts`, `SupabaseClienteRepository.ts` e `SupabaseProdutoRepository.ts` (consultas em lote + RPCs atômicas definidas em `supabase/schema.sql` com RLS obrigatório exigindo `auth.uid()`).
  - `src/data/database/` e `src/data/repositories/`: implementação legada em SQLite local (`expo-sqlite`) mantida compatível com as mesmas interfaces e coberta pelos testes de integração em memória.
- `src/domain/`: entidades (`Cliente`, `Pedido`, `ItemPedido`, `Produto`, `RodadaPurrinha`, `PagamentoParcial`), interfaces de repositório (`IClienteRepository`, `IProdutoRepository`), casos de uso (`GerenciarAtendimentosUseCase`, `AdicionarProdutoClienteUseCase`, `FinalizarContaUseCase`, `ControlarCardapioEstoqueUseCase`, `GerenciarPurrinhaUseCase`), utilitários (`moeda.ts`, `datas.ts`, `placarPurrinha.ts`) e testes unitários (`src/domain/__tests__/`).
- `src/presentation/`: telas (`TelaLogin`, `TelaPrincipal`, `TelaCardapio`, `TelaPurrinha`) e componentes (`CardCliente`, `ModalDetalhesCliente`, `LogoAmarelo`), usando `react-native-safe-area-context`, `expo-status-bar`, `RefreshControl` + recarga ao retornar ao primeiro plano (`AppState`) e tokens de `src/theme/colors.ts` (texto escuro `#241F18` sempre sobre fundos amarelos).

Regras de negócio críticas de conta única, fiado, Purrinha e promoções:
- **Segurança (Auth + RLS):** todas as 6 tabelas do PostgreSQL têm RLS habilitado com acesso bloqueado para `anon` e permitido apenas para sessões JWT autenticadas (`auth.uid() IS NOT NULL`). Operações compostas (lançamento/ajuste de itens, purrinha, estornos, pagamento parcial, "Pagar depois" e arquivamento) rodam via funções RPC `SECURITY INVOKER` com bloqueio `FOR UPDATE`.
- **Conta única (Purrinha sem pagamento separado):** as derrotas de Purrinha ficam na tabela `rodadas_purrinha` (abatendo estoque atomicamente junto ao registro e gravando `estoque_baixado`), mas **nunca** são pagas separadamente — o valor das rodadas compõe a conta única do cliente.
- **Pagamento parcial e "Pagar depois" (dias em atraso):** pagamentos parciais ficam na tabela `pagamentos_parciais` (vinculada a `pedidos` com `ON DELETE CASCADE`) com histórico e estorno individual. O saldo restante é `max(0, totalBruto - totalPagoParcial)`. A marcação explícita `"Pagar depois"` (`pedidos.pendurado` e `pedidos.data_pendurado`) exibe etiqueta visual no card e nos detalhes e conta **dias em atraso** por dias de calendário locais a partir de `data_pendurado` (mantendo aviso a partir de `pedidos.data` para contas não marcadas que virarem o dia em aberto). Enquanto houver saldo restante (`> 0`), a etiqueta permanece mesmo após pagamentos parciais e só é removida ao zerar o saldo ou quitar a conta.
- **Permanência no placar da Purrinha:** ao arquivar definitivamente uma comanda fechada, as rodadas de Purrinha são quitadas e desvinculadas (`pedido_id = NULL`) para permanecerem no placar (`CONTA FECHADA`) até o dono remover o jogador ou limpar as contas fechadas.
- **Recálculo de promoções:** itens de consumo e rodadas de Purrinha **em aberto** recalculam automaticamente pelo preço/promoção atual do produto no cardápio; rodadas de contas já fechadas preservam o valor registrado (`valor_registrado`).
- **Migrações seguras:** qualquer evolução no schema do PostgreSQL (`supabase/schema.sql`) ou SQLite deve ser idempotente/incremental, sem `DROP TABLE` nem perda de dados existentes.

## Ambientes (`amarelo-dev` vs `amarelo-prod`) e Fluxo de Migrações

- O projeto usa dois bancos Supabase isolados: **`amarelo-dev`** (desenvolvimento/testes) e **`amarelo-prod`** (produção do bar).
- O arquivo `.env` local (ignorado no `.gitignore`) e o perfil EAS **`preview`** (`environment: "preview"`, `EXPO_PUBLIC_APP_ENV=development`) devem apontar sempre para `amarelo-dev`.
- O perfil EAS **`production`** (`environment: "production"`, `EXPO_PUBLIC_APP_ENV=production`) gera o APK oficial apontando para `amarelo-prod`, sem exibir o selo visual `AMBIENTE DEV`.
- Nunca coloque URLs ou chaves reais do Supabase em `eas.json`, `app.json` ou arquivos versionados no Git.
- **Fluxo obrigatório de migrações SQL:** toda nova migração em `supabase/migrations/` deve ser aplicada e testada primeiro no **`amarelo-dev`**; só aplique no **`amarelo-prod`** após validação completa no app e backup prévio do banco de produção.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `npx.cmd eas-cli@latest <command>` (or `bunx eas-cli <command>` in Bun projects); substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx.cmd expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
