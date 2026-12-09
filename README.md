<p align="center">
  <img src="./assets/logo.png" alt="Logo Amarelo" width="128" />
</p>

<h1 align="center">Amarelo (<code>gerenciador-bar</code>)</h1>

<p align="center">
  Aplicativo mobile desenvolvido em React Native, Expo, TypeScript e <strong>Supabase (Auth JWT + PostgreSQL com RLS e RPCs atômicas)</strong> para controlar a operação diária de um bar em um ou mais celulares: comandas abertas, estoque, promoções por lote, placar da Purrinha e controle de fiado.
</p>

---

## 1. Visão Geral e Problema Real

Em bares de atendimento rápido no balcão ou na calçada, o controle de consumo costuma depender de papel ou memória, gerando erros em quatro situações recorrentes:

- Contas que ficam abertas de um dia para o outro (**fiado / "Pagar depois"**) com pagamentos parciais ao longo dos dias.
- Cálculo manual de **promoções por lote** (ex.: 3 cervejas por R$ 12,00 mais unidades avulsas no preço unitário).
- Controle de **estoque em tempo real** no momento de lançar um pedido, para avisar rapidamente quando uma bebida está acabando.
- Registro de rodadas de **Purrinha**, em que quem perde paga um combo de cervejas que precisa entrar na conta única do cliente, abater estoque e aparecer no placar da roda.

O **Amarelo** (`gerenciador-bar`) resolve esse fluxo no celular com autenticação JWT (`Supabase Auth` + `expo-secure-store`) e persistência compartilhada em PostgreSQL (`Supabase Free Tier`) protegida por **Row Level Security (RLS)** e **funções RPC atômicas**. Os diagramas de modelagem inicial do projeto (casos de uso e classes) também estão disponíveis em [`docs/`](./docs/).

---

## 2. Funcionalidades Principais

- **Autenticação JWT e operação em múltiplos celulares:**
  - Tela de login bloqueando o acesso às comandas enquanto não houver sessão válida, com armazenamento criptografado do token via `expo-secure-store` (chunking de 1800 caracteres para respeitar o limite nativo de 2048 bytes), renovação automática ao retornar ao primeiro plano e logout seguro.
  - Sincronização entre aparelhos com *pull-to-refresh* (`RefreshControl`), recarga automática ao retornar ao app (`AppState`) e cache em memória por sessão (*Stale-While-Revalidate*) para trocas de tela instantâneas.
- **Identidade visual Amarelo e navegação limpa:**
  - Paleta suave centralizada em [`src/theme/colors.ts`](./src/theme/colors.ts) (fundo `#FAF7F0`, amarelo `#E0B44C`, destaque `#F6E9C3` e texto escuro `#241F18` sempre sobre fundos amarelos).
  - Barra superior com atalhos por ícones (`@expo/vector-icons`) e **menu lateral hambúrguer** (`MenuLateral.tsx`) exibindo a logo no topo e acesso completo a Comandas, Cardápio e Estoque, Placar da Purrinha e Sair da conta.
- **Comandas e fechamento com janela de desfazer:**
  - Abertura de comandas por cliente/mesa, visualização de detalhes e ajuste rápido de quantidade (`−` / `+`) em itens já lançados, devolvendo ao estoque apenas o que foi efetivamente abatido.
  - Fechamento de conta com barra de **5 segundos para "Desfazer"**. Caso o usuário navegue para outra tela, feche outra conta ou faça logout durante essa janela, o arquivamento pendente é concluído antes da troca para evitar registros órfãos.
- **Cardápio, promoções por lote e destaque de estoque:**
  - Cadastro, edição e remoção de produtos com validação unificada de preço, estoque inteiro não negativo e consistência de promoção (quantidade mínima de 2 unidades e preço promocional maior que zero).
  - Aplicação automática da regra de lotes (`Math.floor(qtd / tamanhoCombo) * precoCombo + (qtd % tamanhoCombo) * precoUnitario`), recalculando itens e rodadas em aberto quando o cardápio é atualizado.
  - **Destaque visual de estoque** ao lançar itens (`+ PRODUTO`) e ao escolher combos da Purrinha, com indicador grande e faixas de cor (`> 5` verde, `1–5` laranja, `0` vermelho/`ESGOTADO`), sem travar a venda quando o estoque está zerado.
- **Purrinha integrada à conta única:**
  - Registro de derrotas por combo com baixa atômica de estoque. A Purrinha nunca é paga separadamente — seu valor compõe a conta única do cliente.
  - Possibilidade de estornar a última rodada lançada por engano (`DESFAZER ÚLTIMA (-1)`).
  - Tela de **Placar da Purrinha** com ranking de derrotas e status `CONTA ABERTA` (exibindo o saldo atual no bar) ou `CONTA FECHADA` (mantendo o jogador no placar após fechar a conta até o dono remover individualmente via `✕` ou em lote via `LIMPAR`).
- **Pagamentos parciais e "Pagar depois" (fiado):**
  - Registro de pagamentos parciais descontados do total bruto (`saldoRestante = max(0, totalBruto - totalPagoParcial)`), com histórico de data/valor e estorno individual. Se o valor informado cobrir o saldo restante, o app oferece quitar e fechar a conta completa.
  - Ação explícita **`⏳ PAGAR DEPOIS`** dentro da comanda (com opção de desmarcar em caso de toque acidental), exibindo etiqueta visual **`PAGAR DEPOIS • Hoje`** ou **`PAGAR DEPOIS • N dia(s) em atraso`** tanto no card da lista quanto no cabeçalho dos detalhes.
  - Contagem de dias em atraso por dias de calendário locais a partir da data da marcação (`data_pendurado`), mantendo também o aviso a partir da abertura (`pedidos.data`) caso uma conta não marcada vire o dia em aberto. A etiqueta permanece após pagamentos parciais e é removida automaticamente ao zerar o saldo ou quitar a conta.

---

## 3. Arquitetura e Decisões Técnicas

O código é organizado em três camadas sob `src/`, com injeção manual de dependências via `useMemo`, proteção de sessão JWT e navegação por estado local (`PRINCIPAL | CARDAPIO | PURRINHA`) em [`App.tsx`](./App.tsx):

```text
.
├── App.tsx
├── assets/
│   ├── logo.png                          # Logo do app (Login e Menu Lateral)
│   ├── icon.png                          # Ícone principal (1024x1024)
│   ├── android-icon-foreground.png       # Ícone adaptativo Android (safe zone)
│   ├── splash-icon.png                   # Splash screen (expo-splash-screen)
│   └── favicon.png
├── supabase/
│   ├── schema.sql                        # Schema PostgreSQL idempotente, RLS obrigatório e RPCs atômicas
│   └── SETUP.md                          # Guia passo a passo de configuração no Supabase Free Tier
├── src/
│   ├── theme/
│   │   └── colors.ts                     # Paleta centralizada "Amarelo" com contraste acessível
│   ├── data/
│   │   ├── supabase/
│   │   │   ├── supabaseClient.ts         # Cliente Supabase + leitura estática de EXPO_PUBLIC_*
│   │   │   ├── secureStorage.ts          # Persistência JWT criptografada em expo-secure-store (chunking)
│   │   │   ├── authService.ts            # Login, logout, validação e tradução de erros Auth
│   │   │   ├── supabaseError.ts          # Tradução de erros PostgREST/RPC e expiração de JWT
│   │   │   ├── SupabaseClienteRepository.ts
│   │   │   └── SupabaseProdutoRepository.ts
│   │   ├── database/
│   │   │   └── database.ts               # Camada legada SQLite + migrações incrementais (v1..v5)
│   │   ├── repositories/                 # Repositórios SQLite compatíveis com IClienteRepository/IProdutoRepository
│   │   └── __tests__/                    # Testes de secureStorage, authService, repositórios Supabase e SQLite
│   ├── domain/
│   │   ├── entities/                     # Cliente, ItemPedido, PagamentoParcial, Pedido, Produto, RodadaPurrinha
│   │   ├── repositories/                 # Interfaces IClienteRepository e IProdutoRepository
│   │   ├── usecases/                     # Casos de uso desacoplados da camada de persistência
│   │   ├── utils/                        # datas.ts, moeda.ts, placarPurrinha.ts
│   │   └── __tests__/                    # Testes unitários das regras puras e casos de uso
│   └── presentation/
│       ├── state/
│       │   └── cacheSessao.ts            # Cache em memória por sessão (Stale-While-Revalidate)
│       ├── components/                   # CardCliente, ModalDetalhesCliente, MenuLateral, LogoAmarelo
│       └── screens/                      # TelaLogin, TelaPrincipal, TelaCardapio, TelaPurrinha
└── docs/                                 # Diagramas de caso de uso, classes e capturas de tela
```

### Fluxo entre Camadas

```mermaid
flowchart LR
  UI["Presentation (Telas, Modais e Cache de Sessão)"] --> UC["Domain UseCases"]
  UC --> ENT["Domain Entities e Utils"]
  UC --> IFACE["Domain Repository Interfaces"]
  IFACE --> REPO["Supabase Repositories (Auth JWT + RPCs)"]
  REPO --> DB["Supabase PostgreSQL (RLS + FOR UPDATE)"]
```

### Modelo Relacional PostgreSQL (`supabase/schema.sql`)

```mermaid
erDiagram
  produtos ||--o{ itens_pedido : "RESTRICT"
  produtos ||--o{ rodadas_purrinha : "SET NULL"
  pedidos ||--|| clientes : "CASCADE"
  pedidos ||--o{ itens_pedido : "CASCADE"
  pedidos ||--o{ rodadas_purrinha : "SET NULL"
  pedidos ||--o{ pagamentos_parciais : "CASCADE"

  produtos {
    bigint id PK
    text nome
    numeric preco
    int quantidade_estoque
    int qtd_promocao
    numeric preco_promocao
  }

  pedidos {
    bigint id PK
    timestamptz data
    boolean status_pagamento
    boolean pendurado
    timestamptz data_pendurado
  }

  clientes {
    bigint id PK
    text nome
    bigint pedido_id UK
  }

  itens_pedido {
    bigint id PK
    bigint pedido_id FK
    bigint produto_id FK
    int quantidade
    int estoque_baixado
  }

  rodadas_purrinha {
    bigint id PK
    bigint pedido_id FK
    text cliente_nome
    bigint produto_id FK
    text produto_nome
    int quantidade
    numeric valor_registrado
    boolean pago
    timestamptz data
    int estoque_baixado
  }

  pagamentos_parciais {
    bigint id PK
    bigint pedido_id FK
    numeric valor
    timestamptz data
  }
```

### Decisões de Engenharia Aplicadas

- **Autenticação JWT e Row Level Security (RLS):** todas as 6 tabelas no PostgreSQL têm `ENABLE ROW LEVEL SECURITY`, acesso revogado para `anon` e políticas exigindo `auth.uid() IS NOT NULL`. As sessões ficam criptografadas no aparelho via `expo-secure-store` com divisão em blocos de 1800 caracteres para respeitar o limite nativo de 2048 bytes.
- **Operações compostas atômicas via RPC (`SECURITY INVOKER` + `FOR UPDATE`):** abertura de comanda, lançamento/ajuste de itens com baixa/estorno de estoque, registro/estorno de rodadas da Purrinha, pagamentos parciais, marcação `"Pagar depois"` e arquivamento definitivo executam dentro de funções SQL no PostgreSQL, evitando condições de corrida quando dois celulares operam ao mesmo tempo.
- **Inversão de dependência por interfaces:** os casos de uso dependem de `IClienteRepository` e `IProdutoRepository`, mantendo a camada SQLite legada compatível para testes de integração em memória (`node:sqlite`) e permitindo testar os repositórios Supabase sem depender de rede.
- **Consulta única aninhada e cache em memória (*Stale-While-Revalidate*):** `SupabaseClienteRepository.listarClientesAtivos()` e `buscarPorId()` carregam clientes, pedidos, itens, rodadas de Purrinha e pagamentos parciais em **1 única consulta aninhada** no PostgREST. Na apresentação, [`cacheSessao.ts`](./src/presentation/state/cacheSessao.ts) preserva os últimos dados carregados durante a sessão (e limpa tudo ao sair/expirar o token), eliminando telas vazias durante a navegação enquanto revalida silenciosamente em segundo plano.
- **Casos de borda tratados explicitamente:**
  - **Estorno exato de estoque (`estoque_baixado`):** tanto em `itens_pedido` quanto em `rodadas_purrinha`, o banco registra `LEAST(estoque_anterior, quantidade)` no momento da baixa. Ao estornar ou cancelar, devolve apenas o que foi efetivamente abatido, evitando inflar estoque quando o item ou combo foi lançado com estoque zerado ou parcial.
  - **Precisão monetária e parsing estrito:** valores monetários passam por arredondamento em centavos (`arredondarMoeda`) e validação por regex (`parsearDecimalSeguro` / `parsearInteiroSeguro`), rejeitando entradas parciais como `"12abc"`.
  - **Dias em atraso imunes a fuso/horário de verão:** `calcularDiasEmAtraso` normaliza ano/mês/dia locais com `Date.UTC` antes de dividir por `86_400_000` ms.
  - **Proteção contra duplo toque na UI:** ações assíncronas bloqueiam cliques repetidos durante a escrita no banco.

---

## 4. Stack Tecnológica

Versões conforme [`package.json`](./package.json):

| Categoria | Tecnologia | Versão |
| :--- | :--- | :--- |
| Framework Mobile | Expo | `~58.0.19` |
| UI Nativa | React Native / React | `0.88.0` / `19.3.0` |
| Linguagem | TypeScript (`strict: true`) | `~6.0.3` |
| Backend / Auth | `@supabase/supabase-js` / `expo-secure-store` | `^2.120.0` / `~58.0.3` |
| Polyfill URL | `react-native-url-polyfill` | `^4.0.0` |
| Ícones e Splash | `@expo/vector-icons` / `expo-splash-screen` | `^15.0.2` / `~58.0.15` |
| Layout / Sistema | `react-native-safe-area-context` / `expo-status-bar` | `~5.11.1` / `~58.0.4` |
| Banco Local (legado/testes) | `expo-sqlite` | `~58.0.14` |
| Testes | `jest` / `jest-expo` / `@types/jest` | `~30.5.2` / `~58.0.16` / `30.0.0` |
| Linter | `eslint` / `eslint-config-expo` | `^9.39.5` / `~58.0.4` |

---

## 5. Qualidade e Testes

Scripts configurados no [`package.json`](./package.json):

```bash
# Verificação de tipos TypeScript (tsc --noEmit)
npm run typecheck

# Análise estática (ESLint via Expo)
npm run lint

# Suíte de testes automatizados (Jest / jest-expo)
npm test -- --watchAll=false
```

> **Windows PowerShell:** caso a `ExecutionPolicy` bloqueie `npm.ps1` ou `npx.ps1`, execute os mesmos comandos usando `npm.cmd` e `npx.cmd` (ex.: `npm.cmd run typecheck`, `npm.cmd test -- --watchAll=false`).

### Cobertura Atual da Suíte (9 suítes / 47 testes)

| Arquivo | O que valida |
| :--- | :--- |
| [`moeda.test.ts`](./src/domain/__tests__/moeda.test.ts) | Arredondamento em centavos (ponto flutuante), formatação BRL e parsing seguro de decimais/inteiros |
| [`datas.test.ts`](./src/domain/__tests__/datas.test.ts) | Cálculo de dias em atraso por calendário local (mesmo dia, meia-noite, virada de mês/ano) e formatação `DD/MM` |
| [`produto-e-item.test.ts`](./src/domain/__tests__/produto-e-item.test.ts) | Validações de cadastro/edição de produtos e promoções, limite de estoque em 0 e cálculo de combos + excedentes avulsos |
| [`pedido-e-purrinha.test.ts`](./src/domain/__tests__/pedido-e-purrinha.test.ts) | Conta única (consumo + Purrinha), pagamentos parciais múltiplos, marcação `"Pagar depois"`, recálculo de promoções e placar |
| [`usecases.test.ts`](./src/domain/__tests__/usecases.test.ts) | Regras de casos de uso (validação de edição de cardápio, alerta ao zerar estoque, pagamentos parciais, `"Pagar depois"` e placar) |
| [`purrinha-estoque.test.ts`](./src/data/__tests__/purrinha-estoque.test.ts) | Testes de integração com SQLite real em memória (`node:sqlite`): baixa/estorno de estoque na Purrinha (`0 → 0`, `2 → 2`, `10 → 10`) e migração incremental `v4 → v5` |
| [`secureStorage.test.ts`](./src/data/__tests__/secureStorage.test.ts) | Chunking de tokens JWT acima de 1800 caracteres e limpeza completa no `expo-secure-store` |
| [`authService.test.ts`](./src/data/__tests__/authService.test.ts) | Validação de credenciais, validação de `.env` e tradução de erros de autenticação/expiração de sessão |
| [`supabaseRepositories.test.ts`](./src/data/__tests__/supabaseRepositories.test.ts) | Repositórios Supabase (`SupabaseProdutoRepository` e `SupabaseClienteRepository`), consulta única aninhada, RPCs atômicas, tradução de erros de rede/FK e logout automático em JWT expirado |

---

## 6. Como Executar Localmente

### Pré-requisitos

- **Node.js** e **npm** instalados.
- Conta gratuita no **Supabase** (Free Tier) com o script [`supabase/schema.sql`](./supabase/schema.sql) executado no SQL Editor e pelo menos um usuário criado em **Authentication → Users** (passo a passo completo em [`supabase/SETUP.md`](./supabase/SETUP.md)).
- Aplicativo **Expo Go** instalado no celular (Android ou iOS), conectado à mesma rede Wi-Fi do computador.

### Passo a passo

```bash
# 1. Clonar o repositório
git clone https://github.com/dinhocsss/gerenciador-bar-master.git
cd gerenciador-bar-master

# 2. Instalar dependências
npm ci

# 3. Configurar variáveis de ambiente (copie o modelo e preencha no .env)
cp .env.example .env
# No Windows PowerShell: Copy-Item .env.example .env
```

Abra o arquivo `.env` criado na raiz e preencha apenas as duas variáveis públicas do seu projeto Supabase (**nunca** utilize a chave `service_role` no aplicativo):

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

Em seguida, inicie o servidor de desenvolvimento do Expo:

```bash
# 4. Iniciar o Expo Go limpando o cache
npx expo start --clear
```

Escaneie o QR Code exibido no terminal com o **Expo Go**. Caso a rede local bloqueie a conexão direta, utilize o modo túnel (o pacote `@expo/ngrok` já está nas dependências de desenvolvimento):

```bash
npx expo start --tunnel
```

*(No Windows PowerShell, use `npm.cmd ci` e `npx.cmd expo start --clear`.)*

---

## 7. Demonstração Visual (Capturas de Tela)

<table>
  <tr>
    <td align="center">
      <img src="./docs/screenshots/01-tela-login.jpg" alt="Tela de Login com autenticação JWT" width="240" /><br />
      <sub><strong>Tela de Login (JWT)</strong></sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/02-menu-lateral.jpg" alt="Menu lateral com logo e navegação" width="240" /><br />
      <sub><strong>Menu Lateral</strong></sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/03-tela-principal.jpg" alt="Tela principal de comandas e etiqueta Pagar Depois" width="240" /><br />
      <sub><strong>Comandas e "Pagar Depois"</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="./docs/screenshots/04-detalhes-comanda.jpg" alt="Detalhes da comanda com pagamento parcial" width="240" /><br />
      <sub><strong>Detalhes da Comanda e Pagamento Parcial</strong></sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/05-selecao-produtos.jpg" alt="Seleção de produtos com destaque de estoque" width="240" /><br />
      <sub><strong>Seleção de Produtos com Estoque</strong></sub>
    </td>
    <td align="center">
      <img src="./docs/screenshots/06-placar-purrinha.jpg" alt="Placar da Purrinha" width="240" /><br />
      <sub><strong>Placar da Purrinha</strong></sub>
    </td>
  </tr>
</table>
