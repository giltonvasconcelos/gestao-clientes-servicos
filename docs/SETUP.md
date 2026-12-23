# Gestão de Clientes e Serviços — instalação

Site estático (GitHub Pages) + Supabase no projeto existente
**plataforma-cursos** (ref `obwkbvdvizjuijaxsjlo`). As tabelas novas têm
prefixo `gcs_` e não mexem nas tabelas da plataforma de cursos.

## 1. Criar as tabelas no Supabase

1. Abra o projeto **plataforma-cursos** no Supabase → **SQL Editor** → **New query**.
2. Cole o conteúdo inteiro de `supabase/schema.sql` e clique em **Run**.
   - Cria as tabelas `gcs_clientes`, `gcs_catalogo`, `gcs_ordens`,
     `gcs_transacoes`, `gcs_vencimentos`, `gcs_lancamentos_cliente` e
     `gcs_documentos`, com RLS só para o seu e-mail admin
     (`vasconcelos.gilton@gmail.com`), o bucket privado `gcs-documentos`
     e as funções do portal do cliente.
   - É idempotente: rodar de novo não apaga dados.
3. Nova query: cole `supabase/seed-catalogo.sql` e clique em **Run**
   (carrega o catálogo de serviços/produtos; rodar de novo não duplica).
4. Nova query: cole o **arquivo privado de migração do cliente** (o que você
   recebeu à parte, com os dados reais — ele não vai para o GitHub) e
   clique em **Run**.

## 2. Conferir o bucket de documentos

O `schema.sql` já cria o bucket. Confira em **Storage**: deve existir
**`gcs-documentos`** marcado como **Private**.

Se não existir, crie em **Storage → New bucket**: nome `gcs-documentos`,
**Public bucket desligado** — e rode o `schema.sql` de novo para aplicar as
políticas de acesso (só o admin lê/grava).

> No portal, o cliente vê a lista de documentos, mas o download direto não é
> liberado (segurança): o botão **“solicitar envio”** cria uma ordem de
> serviço e você baixa o arquivo no painel e envia ao cliente.

## 3. Publicar no GitHub Pages

1. No repositório do site: **Settings → Pages**.
2. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
3. Branch **`main`**, pasta **`/ (root)`** → **Save**.
4. Aguarde o endereço publicado aparecer na mesma tela e abra para conferir.

## 4. Instalar o PWA no celular

- **Android (Chrome):** abra o site → menu **⋮** → **Instalar aplicativo**
  (ou **Adicionar à tela inicial**) → **Instalar**.
- **iPhone (Safari):** abra o site → **Compartilhar** →
  **Adicionar à Tela de Início** → **Adicionar**.

## 5. Conferência rápida

- [ ] Login no painel com `vasconcelos.gilton@gmail.com` mostra clientes e catálogo.
- [ ] Portal com o código de acesso do cliente (mínimo 8 caracteres) mostra
      ordens, vencimentos e documentos dele — e nada de outro cliente.
- [ ] Solicitar um serviço pelo portal cria uma ordem com status **solicitado**.
- [ ] Bucket `gcs-documentos` continua **Private** no Storage.
