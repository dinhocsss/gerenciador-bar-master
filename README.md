# Gerenciador de Bar (`gerenciador-bar`)

Aplicativo mobile **offline-first** desenvolvido em React Native, Expo e TypeScript para controlar a operação diária de um bar (comandas abertas, estoque, promoções por lote, placar de Purrinha e controle de fiado).

---

## 1. Visão Geral e Problema Real

Em bares de atendimento rápido no balcão ou na calçada, o controle de consumo costuma depender de papel ou memória, gerando erros em quatro situações recorrentes:

- Contas que ficam abertas de um dia para o outro (**fiado / "Pagar depois"**) com pagamentos parciais ao longo dos dias.
- Cálculo manual de **promoções por lote** (ex.: 3 cervejas por R$ 12,00 mais unidades avulsas no preço unitário).
- Controle de **estoque em tempo real** no momento de lançar um pedido, para avisar rapidamente quando uma bebida está acabando.
- Registro de rodadas de **Purrinha**, em que quem perde paga um combo de cervejas que precisa entrar na conta única do cliente, abater estoque e aparecer no placar da roda.

O `gerenciador-bar` resolve esse fluxo localmente no celular, usando SQLite embarcado (`expo-sqlite`), sem necessidade de servidor ou conexão com a internet. Os diagramas de modelagem inicial do projeto (casos de uso e classes) também estão disponíveis em [`docs/`](./docs/).

---

## 2. Funcionalidades Principais

- **Comandas e fechamento com janela de desfazer:**
  - Abertura de comandas por cliente/mesa, visualização de detalhes e ajuste rápido de quantidade (`−` / `+`) em itens já lançados, devolvendo automaticamente unidades ao estoque ao decrementar ou remover.
  - Fechamento de conta com barra de **5 segundos para "Desfazer"**. Caso o usuário navegue para outra tela ou feche outra conta durante essa janela, o arquivamento pendente é concluído antes da troca para evitar registros órfãos.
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

O código é organizado em três camadas sob `src/`, com injeção manual de dependências via `useMemo` e navegação por estado local (`PRINCIPAL | CARDAPIO | PURRINHA`) em [`App.tsx`](./App.tsx):

```text
.
├── App.tsx
├── src/
│   ├── data/
│   │   ├── database/
│   │   │   └── database.ts               # Conexão singleton SQLite, fila de transações e migrações (v1..v5)
│   │   ├── repositories/
│   │   │   ├── ClienteRepository.ts      # Comandas, itens, Purrinha, pagamentos parciais e estoque
│   │   │   └── ProdutoRepository.ts      # CRUD de cardápio e busca por nome
│   │   └── __tests__/
│   │       └── purrinha-estoque.test.ts  # Integração com SQLite real em memória (node:sqlite)
│   ├── domain/
│   │   ├── entities/
│   │   │   ├── Cliente.ts
│   │   │   ├── ItemPedido.ts
│   │   │   ├── PagamentoParcial.ts
│   │   │   ├── Pedido.ts
│   │   │   ├── Produto.ts
│   │   │   └── RodadaPurrinha.ts
│   │   ├── usecases/
│   │   │   ├── AdicionarProdutoClienteUseCase.ts
│   │   │   ├── ControlarCardapioEstoqueUseCase.ts
│   │   │   ├── FinalizarContaUseCase.ts
│   │   │   ├── GerenciarAtendimentosUseCase.ts
│   │   │   └── GerenciarPurrinhaUseCase.ts
│   │   ├── utils/
│   │   │   ├── datas.ts                  # Cálculo de dias em atraso por calendário local
│   │   │   ├── moeda.ts                  # Arredondamento em centavos, formatação BRL e parsing seguro
│   │   │   └── placarPurrinha.ts         # Consolidação e ordenação do placar
│   │   └── __tests__/                    # Testes unitários das regras puras e casos de uso
│   └── presentation/
│       ├── components/
│       │   ├── CardCliente.tsx
│       │   └── ModalDetalhesCliente.tsx
│       └── screens/
│           ├── TelaCardapio.tsx
│           ├── TelaPrincipal.tsx
│           └── TelaPurrinha.tsx
└── docs/                                 # Diagramas de caso de uso, classes e capturas de tela
```

### Fluxo entre Camadas

```mermaid
flowchart LR
  UI["Presentation (Telas e Modais)"] --> UC["Domain UseCases"]
  UC --> ENT["Domain Entities e Utils"]
  UC --> REPO["Data Repositories"]
  REPO --> DB["SQLite Local (gerenciador_bar.db)"]
```

### Modelo Relacional SQLite (`PRAGMA user_version = 5`)

```mermaid
erDiagram
  produtos ||--o{ itens_pedido : "RESTRICT"
  produtos ||--o{ rodadas_purrinha : "SET NULL"
  pedidos ||--|| clientes : "CASCADE"
  pedidos ||--o{ itens_pedido : "CASCADE"
  pedidos ||--o{ rodadas_purrinha : "SET NULL"
  pedidos ||--o{ pagamentos_parciais : "CASCADE"

  produtos {
    int id PK
    text nome
    real preco
    int quantidade_estoque
    int qtd_promocao
    real preco_promocao
  }

  pedidos {
    int id PK
    text data
    int status_pagamento
    int pendurado
    text data_pendurado
  }

  clientes {
    int id PK
    text nome
    int pedido_id UK
  }

  itens_pedido {
    int id PK
    int pedido_id FK
    int produto_id FK
    int quantidade
  }

  rodadas_purrinha {
    int id PK
    int pedido_id FK
    text cliente_nome
    int produto_id FK
    text produto_nome
    int quantidade
    real valor_registrado
    int pago
    text data
    int estoque_baixado
  }

  pagamentos_parciais {
    int id PK
    int pedido_id FK
    real valor
    text data
  }
```

### Decisões de Engenharia Aplicadas

- **Persistência local e integridade referencial:** conexão singleton em `database.ts` com `PRAGMA foreign_keys = ON` e `PRAGMA journal_mode = WAL`.
- **Transações atômicas serializadas (`executarEmTransacao`):** o `expo-sqlite` usa `withTransactionAsync` na conexão ativa; uma fila de Promises serializa transações concorrentes no JavaScript para evitar entrelaçamento de queries sem perder o `PRAGMA foreign_keys = ON`.
- **Migrações incrementais preservando dados (`user_version` 1 → 5):** a inicialização usa `CREATE TABLE IF NOT EXISTS` e `ALTER TABLE` condicional após inspecionar `PRAGMA table_info`. Não há `DROP TABLE` nem reset de banco ao atualizar o app.
- **Eliminação de consultas N+1:** `ClienteRepository.listarClientesAtivos()` busca comandas ativas, itens, rodadas de Purrinha e pagamentos parciais em 4 consultas em lote (`WHERE pedido_id IN (...)`).
- **Casos de borda tratados explicitamente:**
  - **Estorno exato de estoque na Purrinha:** ao registrar uma derrota, `rodadas_purrinha.estoque_baixado` grava `Math.min(estoqueAnterior, qtdCombo)`. No estorno, o cálculo usa `rodada.estoque_baixado ?? rodada.quantidade` (com `??` para que `0` nunca caia no fallback), evitando que estornar uma rodada lançada com estoque `0` ou `2` devolva indevidamente `3` unidades.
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
| Banco Local | `expo-sqlite` | `~58.0.14` |
| Layout / Sistema | `react-native-safe-area-context` / `expo-status-bar` | `~5.11.1` / `~58.0.4` |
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

### Cobertura Atual da Suíte (6 suítes / 28 testes)

| Arquivo | O que valida |
| :--- | :--- |
| [`moeda.test.ts`](./src/domain/__tests__/moeda.test.ts) | Arredondamento em centavos (ponto flutuante), formatação BRL e parsing seguro de decimais/inteiros |
| [`datas.test.ts`](./src/domain/__tests__/datas.test.ts) | Cálculo de dias em atraso por calendário local (mesmo dia, meia-noite, virada de mês/ano) e formatação `DD/MM` |
| [`produto-e-item.test.ts`](./src/domain/__tests__/produto-e-item.test.ts) | Validações de cadastro/edição de produtos e promoções, limite de estoque em 0 e cálculo de combos + excedentes avulsos |
| [`pedido-e-purrinha.test.ts`](./src/domain/__tests__/pedido-e-purrinha.test.ts) | Conta única (consumo + Purrinha), pagamentos parciais múltiplos, marcação `"Pagar depois"`, recálculo de promoções e placar |
| [`usecases.test.ts`](./src/domain/__tests__/usecases.test.ts) | Regras de casos de uso (validação de edição de cardápio, alerta ao zerar estoque, pagamentos parciais, `"Pagar depois"` e placar) |
| [`purrinha-estoque.test.ts`](./src/data/__tests__/purrinha-estoque.test.ts) | Testes de integração com SQLite real em memória (`node:sqlite`): baixa/estorno de estoque na Purrinha (`0 → 0`, `2 → 2`, `10 → 10`) e migração incremental `v4 → v5` |

---

## 6. Como Executar Localmente

### Pré-requisitos

- **Node.js** e **npm** instalados.
- Aplicativo **Expo Go** instalado no celular (Android ou iOS), conectado à mesma rede Wi-Fi do computador.

### Passo a passo

```bash
# 1. Clonar o repositório
git clone https://github.com/dinhocsss/gerenciador-bar-master.git
cd gerenciador-bar-master

# 2. Instalar dependências
npm ci

# 3. Iniciar o servidor de desenvolvimento do Expo
npx expo start
```

Escaneie o QR Code exibido no terminal com o **Expo Go**. Caso a rede local bloqueie a conexão direta, utilize o modo túnel (o pacote `@expo/ngrok` já está nas dependências de desenvolvimento):

```bash
npx expo start --tunnel
```

*(No Windows PowerShell, use `npm.cmd ci` e `npx.cmd expo start`.)*

---

## 7. Demonstração Visual (Capturas de Tela)

| Tela Principal (Comandas e "Pagar Depois") | Detalhes da Comanda e Pagamento Parcial |
| :---: | :---: |
| ![Comandas e Pagar Depois](./docs/screenshots/01-comandas-pagar-depois.png) | ![Detalhes da Comanda e Parcial](./docs/screenshots/02-detalhes-comanda-parcial.png) |

| Seleção de Produtos com Estoque em Destaque | Placar da Purrinha |
| :---: | :---: |
| ![Seleção de Produtos e Estoque](./docs/screenshots/03-selecao-produtos-estoque.png) | ![Placar da Purrinha](./docs/screenshots/04-placar-purrinha.png) |

> **Para preencher as capturas acima:** salve 4 prints do aplicativo no celular dentro da pasta `docs/screenshots/` com os nomes exatos:
> 1. `01-comandas-pagar-depois.png` — Lista principal com cards abertos, saldo restante e etiqueta `PAGAR DEPOIS` / dias em atraso.
> 2. `02-detalhes-comanda-parcial.png` — Modal de detalhes mostrando itens, bloco da Purrinha, histórico de pagamento parcial e ação `PAGAR DEPOIS`.
> 3. `03-selecao-produtos-estoque.png` — Tela de `+ PRODUTO` exibindo os badges grandes de estoque (verde, laranja e vermelho/esgotado).
> 4. `04-placar-purrinha.png` — Placar da Purrinha com ranking de derrotas e status `CONTA ABERTA` / `CONTA FECHADA`.
