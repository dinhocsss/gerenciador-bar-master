# Configuração do Supabase (Free Tier)

Este guia descreve como configurar o projeto no Supabase para rodar o **Amarelo** com autenticação JWT, Row Level Security (RLS) e funções RPC atômicas.

## 1. Criar o projeto e obter as credenciais

1. Acesse [supabase.com](https://supabase.com) e crie um projeto no plano gratuito (Free Tier).
2. No painel do projeto, vá em **Project Settings → API** e copie:
   - **Project URL** (`EXPO_PUBLIC_SUPABASE_URL`)
   - **anon / public key** (`EXPO_PUBLIC_SUPABASE_ANON_KEY`)
3. Crie um arquivo `.env` na raiz do repositório (baseado no `.env.example`) e preencha essas duas chaves.
   - **Nunca** coloque a chave `service_role` no aplicativo nem versione o arquivo `.env`.

## 2. Executar o script de schema, RLS e RPCs

1. No painel do Supabase, abra **SQL Editor → New query**.
2. Copie todo o conteúdo do arquivo [`supabase/schema.sql`](./schema.sql), cole no editor e clique em **Run**.
3. O script é idempotente e cria:
   - As 6 tabelas (`produtos`, `pedidos`, `clientes`, `itens_pedido`, `rodadas_purrinha`, `pagamentos_parciais`) com chaves estrangeiras, `CHECK` constraints e índices.
   - **Row Level Security (RLS)** habilitado em todas as tabelas com bloqueio total para `anon` e acesso liberado apenas para usuários com JWT válido (`auth.uid() IS NOT NULL`).
   - **Funções RPC atômicas** (`SECURITY INVOKER` + `FOR UPDATE`) para garantir integridade de estoque, `estoque_baixado`, pagamentos parciais, "Pagar depois", purrinha e arquivamento de comandas mesmo quando dois celulares operam simultaneamente.

## 3. Configurar autenticação (somente contas criadas pelo dono)

1. Vá em **Authentication → Providers → Email**.
2. Mantenha **Email** habilitado.
3. Desative **Allow new users to sign up** em **Authentication → Sign In / Providers** (ou **User Signups**) para impedir cadastros públicos.
4. Em **Authentication → Users → Add user → Create new user**, cadastre o e-mail e a senha de cada pessoa autorizada a usar o app (ex.: dono e atendentes), marcando **Auto Confirm User**.

## 4. Validar no aplicativo

1. Reinicie o servidor Expo limpando o cache:
   ```bash
   npx.cmd expo start --clear
   ```
2. Faça login no Expo Go com o usuário criado no passo 3.
3. Cadastre um produto no **Cardápio**, abra uma comanda e teste o fluxo com dois aparelhos (puxe para baixo para atualizar ou alterne para o app em primeiro plano).
