import type { Payload } from 'payload'
import { sql } from '@payloadcms/db-postgres'

// O banco de produção (Postgres) não cria tabelas sozinho como o SQLite local, e o
// projeto não usa migrações. Então, ao iniciar, o site garante a tabela do placar do
// jogo, com a mesma estrutura que o Payload gera (`payload migrate:create`). Tudo é
// "se ainda não existir": rodar de novo não muda nada.
const SQL = `
DO $$ BEGIN
  CREATE TYPE "public"."enum_recordes_nivel" AS ENUM('facil', 'medio', 'dificil');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "recordes" (
  "id" serial PRIMARY KEY NOT NULL,
  "nome" varchar NOT NULL,
  "pontos" numeric NOT NULL,
  "musica" varchar NOT NULL,
  "nivel" "enum_recordes_nivel" NOT NULL,
  "conceito" varchar,
  "precisao" numeric,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "recordes_pontos_idx" ON "recordes" USING btree ("pontos");
CREATE INDEX IF NOT EXISTS "recordes_musica_idx" ON "recordes" USING btree ("musica");
CREATE INDEX IF NOT EXISTS "recordes_updated_at_idx" ON "recordes" USING btree ("updated_at");
CREATE INDEX IF NOT EXISTS "recordes_created_at_idx" ON "recordes" USING btree ("created_at");

-- ligação usada pelo admin do Payload para "documento sendo editado"
DO $$ BEGIN
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "recordes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_recordes_fk"
    FOREIGN KEY ("recordes_id") REFERENCES "public"."recordes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object OR undefined_table THEN NULL; END $$;

DO $$ BEGIN
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_recordes_id_idx"
    ON "payload_locked_documents_rels" USING btree ("recordes_id");
EXCEPTION WHEN undefined_table THEN NULL; END $$;
`

export async function garantirTabelaRecordes(payload: Payload) {
  if (payload.db.name !== 'postgres') return // no SQLite local o Payload já cria sozinho
  try {
    const db = (payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }).drizzle
    await db.execute(sql.raw(SQL))
  } catch (erro) {
    payload.logger.error({ err: erro, msg: 'Não deu para criar a tabela de recordes do jogo' })
  }
}
