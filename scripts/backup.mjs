// Backup do site, da lojinha e do jogo. Roda no computador (não na Hostinger):
//
//   npm run backup
//
// Lê as conexões de `.env.backup` (fora do git, ver docs/BACKUP.md) e cria
// `backups/AAAA-MM-DD_HHMM/` com:
//
//   payload.dump        banco Postgres do Payload (conteúdo do site)
//   supabase.dump       banco do Supabase inteiro (lojinha, jogo, logins do admin
//                       da loja e a lista de arquivos do Storage)
//   midia/              imagens enviadas pelo /admin (a pasta MEDIA_STATIC_DIR),
//                       baixadas pelo próprio site, com todos os tamanhos
//   produtos/           fotos dos produtos (bucket "produtos" do Supabase Storage)
//   manifesto.json      o que foi salvo, quantos arquivos e o commit da main
//
// Os .dump são do pg_dump em formato custom (-Fc): restaura com pg_restore.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const raiz = process.cwd()
const arquivoEnv = path.join(raiz, '.env.backup')
if (!fs.existsSync(arquivoEnv)) {
  falhar('Falta o arquivo .env.backup na raiz do projeto. Veja docs/BACKUP.md.')
}
process.loadEnvFile(arquivoEnv)

const PAYLOAD_DB = process.env.BACKUP_PAYLOAD_DATABASE_URI || ''
const SUPABASE_DB = process.env.BACKUP_SUPABASE_DATABASE_URI || ''
const SITE = (process.env.BACKUP_SITE_URL || 'https://cerejabloom.com.br').replace(/\/$/, '')
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')
const PASTA_BASE = process.env.BACKUP_DIR || path.join(raiz, 'backups')

for (const [nome, valor] of [
  ['BACKUP_PAYLOAD_DATABASE_URI', PAYLOAD_DB],
  ['BACKUP_SUPABASE_DATABASE_URI', SUPABASE_DB],
  ['NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL],
]) {
  if (!valor) falhar(`Falta ${nome} no .env.backup.`)
}

const pgDump = process.env.PG_DUMP || 'pg_dump'
const versao = spawnSync(pgDump, ['--version'], { encoding: 'utf8' })
if (versao.error || versao.status !== 0) {
  falhar(
    'Não achei o pg_dump. Instale as ferramentas do PostgreSQL (versão 17 ou mais nova)\n' +
      'ou aponte PG_DUMP no .env.backup para o pg_dump.exe. Veja docs/BACKUP.md.',
  )
}

const agora = new Date()
const carimbo =
  `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}` +
  `_${dois(agora.getHours())}${dois(agora.getMinutes())}`
const pasta = path.join(PASTA_BASE, carimbo)
fs.mkdirSync(pasta, { recursive: true })
console.log(`Backup em ${pasta}\n`)

const manifesto = {
  data: agora.toISOString(),
  pg_dump: versao.stdout.trim(),
  site: SITE,
  commit_main: commitDaMain(),
  itens: {},
}
const erros = []

// 1. Bancos
for (const [nome, uri] of [
  ['payload', PAYLOAD_DB],
  ['supabase', SUPABASE_DB],
]) {
  const destino = path.join(pasta, `${nome}.dump`)
  process.stdout.write(`Banco ${nome}... `)
  const r = spawnSync(
    pgDump,
    ['--format=custom', '--no-owner', '--no-privileges', '--file', destino, '--dbname', uri],
    { encoding: 'utf8' },
  )
  if (r.status === 0) {
    const mb = (fs.statSync(destino).size / 1024 / 1024).toFixed(2)
    console.log(`ok (${mb} MB)`)
    manifesto.itens[`${nome}.dump`] = { ok: true, mb: Number(mb) }
  } else {
    console.log('ERRO')
    console.error(r.stderr || r.error)
    erros.push(`banco ${nome}`)
    manifesto.itens[`${nome}.dump`] = { ok: false }
  }
}

// 2. Mídias do Payload, baixadas pelo site (a pasta só existe no servidor)
try {
  process.stdout.write('Mídias do admin... ')
  const res = await fetch(`${SITE}/api/media?limit=0&pagination=false&depth=0`)
  if (!res.ok) throw new Error(`GET /api/media respondeu ${res.status}`)
  const { docs } = await res.json()
  const arquivos = new Map()
  for (const doc of docs) {
    if (doc.filename && doc.url) arquivos.set(doc.filename, doc.url)
    for (const tamanho of Object.values(doc.sizes || {})) {
      if (tamanho?.filename && tamanho?.url) arquivos.set(tamanho.filename, tamanho.url)
    }
  }
  const r = await baixarTodos(arquivos, path.join(pasta, 'midia'), (url) =>
    url.startsWith('http') ? url : `${SITE}${url}`,
  )
  fs.writeFileSync(path.join(pasta, 'midia', '_registros.json'), JSON.stringify(docs, null, 2))
  console.log(`${r.ok}/${arquivos.size} arquivos (${docs.length} mídias)`)
  manifesto.itens.midia = { mídias: docs.length, arquivos: arquivos.size, baixados: r.ok, falhas: r.falhas }
  if (r.falhas.length) erros.push(`${r.falhas.length} mídias do admin`)
} catch (e) {
  console.log('ERRO')
  console.error(e)
  erros.push('mídias do admin')
}

// 3. Fotos dos produtos (Supabase Storage), lista tirada do próprio banco
try {
  process.stdout.write('Fotos dos produtos... ')
  const { default: pg } = await import('pg')
  const cliente = new pg.Client({ connectionString: SUPABASE_DB })
  await cliente.connect()
  const { rows } = await cliente.query(
    "select name from storage.objects where bucket_id = 'produtos' order by name",
  )
  await cliente.end()
  const arquivos = new Map(rows.map((r) => [r.name, r.name]))
  const r = await baixarTodos(
    arquivos,
    path.join(pasta, 'produtos'),
    (nome) =>
      `${SUPABASE_URL}/storage/v1/object/public/produtos/${nome.split('/').map(encodeURIComponent).join('/')}`,
  )
  console.log(`${r.ok}/${arquivos.size} arquivos`)
  manifesto.itens.produtos = { arquivos: arquivos.size, baixados: r.ok, falhas: r.falhas }
  if (r.falhas.length) erros.push(`${r.falhas.length} fotos de produtos`)
} catch (e) {
  console.log('ERRO')
  console.error(e)
  erros.push('fotos dos produtos')
}

manifesto.erros = erros
fs.writeFileSync(path.join(pasta, 'manifesto.json'), JSON.stringify(manifesto, null, 2))

if (erros.length) {
  console.error(`\nBackup INCOMPLETO. Falhou: ${erros.join(', ')}.`)
  process.exit(1)
}
console.log('\nBackup completo.')

// ---------------------------------------------------------------------------

async function baixarTodos(arquivos, destino, montarUrl) {
  fs.mkdirSync(destino, { recursive: true })
  let ok = 0
  const falhas = []
  const fila = [...arquivos]
  async function trabalhador() {
    while (fila.length) {
      const [nome, origem] = fila.shift()
      const url = montarUrl(origem)
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(String(res.status))
        const arquivo = path.join(destino, ...nome.split('/'))
        fs.mkdirSync(path.dirname(arquivo), { recursive: true })
        fs.writeFileSync(arquivo, Buffer.from(await res.arrayBuffer()))
        ok++
      } catch (e) {
        falhas.push({ nome, url, erro: e.message })
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, trabalhador))
  return { ok, falhas }
}

function commitDaMain() {
  spawnSync('git', ['fetch', 'origin', 'main', '--quiet'], { encoding: 'utf8' })
  const r = spawnSync('git', ['rev-parse', 'origin/main'], { encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : null
}

function dois(n) {
  return String(n).padStart(2, '0')
}

function falhar(msg) {
  console.error(msg)
  process.exit(1)
}
