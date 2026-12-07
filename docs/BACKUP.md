# Backup do site, da lojinha e do jogo

Tudo roda no mesmo app Node na Hostinger, mas os dados ficam em lugares
diferentes:

| O quê | Onde vive | Como entra no backup |
| --- | --- | --- |
| Conteúdo do site (textos, músicas, fotos, imprensa...) | Postgres do Payload (`DATABASE_URI`) | `npm run backup` → `payload.dump` |
| Pedidos, produtos, clientes, cupons, recordes do jogo, logins do admin da loja | Banco do Supabase | `npm run backup` → `supabase.dump` |
| Imagens enviadas pelo `/admin` | Pasta `MEDIA_STATIC_DIR` no servidor (fora do git) | `npm run backup` → `midia/` (baixa pelo site) |
| Fotos dos produtos da lojinha | Supabase Storage, bucket `produtos` | `npm run backup` → `produtos/` |
| Variáveis de ambiente | hPanel da Hostinger | **à mão**, ver abaixo |
| Código | GitHub (`main`) | já está no git; o `manifesto.json` anota o commit da `main` |

## Preparar (uma vez só)

1. **pg_dump.** Instale as ferramentas do PostgreSQL 17 (ou mais novo; o
   pg_dump precisa ser da mesma versão do banco ou mais nova):
   `winget install PostgreSQL.PostgreSQL.17`. Se o `pg_dump` não ficar no
   PATH, aponte `PG_DUMP` no `.env.backup` para
   `C:/Program Files/PostgreSQL/17/bin/pg_dump.exe`.
2. **`.env.backup`.** Copie `.env.backup.example` para `.env.backup` e
   preencha:
   - `BACKUP_PAYLOAD_DATABASE_URI`: o `DATABASE_URI` do hPanel. Se o banco
     só aceitar conexão de dentro da Hostinger, libere o seu IP no painel do
     banco (ou rode o backup pelo SSH da Hostinger, ver abaixo).
   - `BACKUP_SUPABASE_DATABASE_URI`: Supabase → botão **Connect** →
     **Session pooler**. A senha é a do banco (Project Settings → Database),
     não a chave publishable.
   - `NEXT_PUBLIC_SUPABASE_URL`: o mesmo do site.
3. `npm install` (o script usa o `pg`, que já vem com o Payload).

## Fazer o backup

```bash
npm run backup
```

Cria `backups/AAAA-MM-DD_HHMM/` (fora do git). No fim ele diz
**Backup completo** ou **Backup INCOMPLETO** com o que falhou; o
`manifesto.json` da pasta guarda os detalhes.

### Variáveis de ambiente (à mão)

O hPanel não tem API para isso. Abra o app Node no hPanel → variáveis de
ambiente e copie todas (`DATABASE_URI`, `PAYLOAD_SECRET`,
`NEXT_PUBLIC_SERVER_URL`, `REVALIDATE_SECRET`, `MEDIA_STATIC_DIR`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e o que
mais tiver) para um gerenciador de senhas (Bitwarden, 1Password...). **Não**
guarde no repositório nem na pasta de backup sincronizada sem criptografia.
O `PAYLOAD_SECRET` é importante: sem ele os logins do `/admin` param de
funcionar depois de uma restauração.

### Código

Confira se o que está no ar é a `main`: no hPanel, o deploy mostra o commit
publicado; compare com `commit_main` no `manifesto.json`.

## Onde guardar

Os dumps têm dados de clientes (nome, e-mail, endereço dos pedidos). Sugestão:
`BACKUP_DIR` apontando para uma pasta do Google Drive/OneDrive no computador
(cópia fora de casa) **e** um HD externo de vez em quando. Apague backups
antigos (ex.: manter os 4 últimos semanais e 1 por mês).

## Automatizar

No Windows, Agendador de Tarefas → Criar tarefa básica → semanal → Ação
"Iniciar um programa":

- Programa: `cmd.exe`
- Argumentos: `/c npm run backup >> backups\agendado.log 2>&1`
- Iniciar em: a pasta do projeto

O Supabase também faz backup diário automático só nos planos pagos; no
gratuito, este script é o único.

## Restaurar

Teste pelo menos uma vez num banco vazio (um Postgres local ou um projeto
Supabase de teste), nunca direto em produção.

**Payload** (banco vazio):

```bash
pg_restore --no-owner --no-privileges --dbname "postgresql://..." payload.dump
```

**Supabase** (projeto novo): o dump tem o banco inteiro, inclusive esquemas
que o Supabase já cria sozinho. Restaure só o que é nosso:

```bash
pg_restore --no-owner --no-privileges --schema public --dbname "postgresql://..." supabase.dump
pg_restore --no-owner --no-privileges --data-only --schema auth --dbname "postgresql://..." supabase.dump
```

Depois crie o bucket `produtos` (o fim de `supabase/schema.sql` faz isso) e
envie a pasta `produtos/` para ele pelo painel do Supabase, mantendo os
mesmos nomes de arquivo (os produtos guardam a URL da foto).

**Mídias do admin:** copie o conteúdo de `midia/` (menos o
`_registros.json`) para a pasta `MEDIA_STATIC_DIR` do servidor pelo
Gerenciador de Arquivos do hPanel ou por SFTP.

**Variáveis:** recoloque no hPanel e faça um novo deploy.

## Rodar pelo SSH da Hostinger (se o banco do Payload não aceitar conexão de fora)

Pelo terminal SSH, na pasta do app, com as variáveis do hPanel carregadas:

```bash
pg_dump --format=custom --no-owner --no-privileges --file ~/payload.dump --dbname "$DATABASE_URI"
tar czf ~/midia.tgz -C "$MEDIA_STATIC_DIR" .
```

e baixe os dois arquivos pelo Gerenciador de Arquivos. (Só funciona se a
Hostinger tiver o `pg_dump` instalado no plano.)
