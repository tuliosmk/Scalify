"""Persistência PostgreSQL para a instalação Python da Escala da Mídia."""
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb


ASSIGNMENT_METADATA = ('assignment_version', 'confirmation', 'manual_source', 'cancelled')


def store_assignment_metadata(state, rows):
    metadata = {}
    for row in rows:
        entry = {key: row[key] for key in ASSIGNMENT_METADATA if key in row}
        if entry:
            metadata[row['id']] = entry
    state['assignment_metadata'] = metadata


class CloudStore:
    def __init__(self, dsn):
        self.dsn = dsn
        self.relational_reads = os.environ.get('SCALIFY_RELATIONAL_READS') == '1'

    def connect(self):
        return psycopg.connect(self.dsn, sslmode='verify-full', connect_timeout=8)

    def ready(self):
        with self.connect() as db:
            db.execute("set local statement_timeout = '2s'")
            initialized = db.execute(
                "select 1 from verbo_janga.estado where id = 1"
            ).fetchone()
            if initialized is None:
                return False
            db.execute("select 1 from verbo_janga.escalas limit 0")
            if self.relational_reads:
                return db.execute(
                    "select exists (select 1 from pg_catalog.pg_trigger "
                    "where tgrelid = 'verbo_janga.estado'::regclass "
                    "and tgname = 'scalify_rel_espelhar' and tgenabled in ('O', 'A')) "
                    "and exists (select 1 from scalify_rel.estado_recomposto n "
                    "join verbo_janga.estado e using (id) where n.id = 1 and n.dados = e.dados)"
                ).fetchone()[0]
            return True

    def start(self, sqlite_path, new_state, require_initialized=False):
        with self.connect() as db:
            db.execute("select pg_advisory_xact_lock(61520261204)")
            if db.execute("select 1 from verbo_janga.estado where id = 1").fetchone():
                if sqlite_path is not None:
                    raise ValueError("O banco em nuvem já está inicializado. O SQLite não foi importado.")
                return
            if require_initialized or self.relational_reads:
                raise ValueError("O banco do Scalify ainda não está inicializado. Confira a conexão com o Supabase migrado.")
            if sqlite_path is None:
                state = new_state(False)
            else:
                path = Path(sqlite_path).resolve().as_uri() + '?mode=ro'
                with closing(sqlite3.connect(path, uri=True)) as source:
                    record = source.execute("select state from app where id = 1").fetchone()
                if not record:
                    raise ValueError("O SQLite informado não contém uma instalação.")
                state = json.loads(record[0])
                if state.get('demo'):
                    raise ValueError("Escolha o banco da instalação real, sem o modo demonstração.")
                state.update(sessions={}, drafts={})
            rows = state.pop('rows')
            store_assignment_metadata(state, rows)
            db.execute("insert into verbo_janga.estado (id, dados) values (1, %s)", (Jsonb(state),))
            self.save_rows(db, rows, [])

    def run(self, operation, writable):
        # O mesmo snapshot inclui o estado e as linhas da escala em cada leitura.
        with self.connect() as db:
            suffix = "for update" if writable else "for share"
            state = db.execute(f"select dados from verbo_janga.estado where id = 1 {suffix}").fetchone()[0]
            if self.relational_reads:
                relational = db.execute(
                    "select dados from scalify_rel.estado_recomposto where id = 1"
                ).fetchone()
                if relational is None or relational[0] != state:
                    raise psycopg.OperationalError("A réplica relacional está fora de sincronia.")
                state = relational[0]
            schedule_table = 'scalify_rel.atribuicoes' if self.relational_reads else 'verbo_janga.escalas'
            records = db.execute(
                "select id, data::text, culto, funcao, voluntario, voluntario_id "
                f"from {schedule_table} order by ordem, id"
            ).fetchall()
            keys = ('id', 'date', 'event', 'role', 'name', 'owner')
            rows = [dict(zip(keys, record)) for record in records]
            metadata = state.pop('assignment_metadata', {})
            state['rows'] = [dict(row, **metadata.get(row['id'], {})) for row in rows]
            result = operation(state)
            if writable:
                updated = state.pop('rows')
                scope = state.get('sc005_scope', {})
                if scope.get('pilot_account_ids'):
                    assignment_scope = scope['assignments']
                    existing_ids = {row['id'] for row in rows}
                    for row in updated:
                        if row['id'] not in existing_ids:
                            assignment_scope.setdefault(row['id'], scope['department']['id'])
                store_assignment_metadata(state, updated)
                row_columns = [{key: row[key] for key in keys} for row in updated]
                self.save_rows(db, row_columns, rows)
                db.execute("update verbo_janga.estado set dados = %s where id = 1", (Jsonb(state),))
            return result

    @staticmethod
    def save_rows(db, rows, previous):
        if rows == previous:
            return
        current_ids = {row['id'] for row in rows}
        removed = [row['id'] for row in previous if row['id'] not in current_ids]
        if removed:
            db.execute("delete from verbo_janga.escalas where id = any(%s)", (removed,))
        old = {row['id']: (index, row) for index, row in enumerate(previous)}
        changes = [(r['id'], r['date'], r['event'], r['role'], r['name'], r['owner'], index)
                   for index, r in enumerate(rows) if old.get(r['id']) != (index, r)]
        if changes:
            with db.cursor() as cursor:
                cursor.executemany(
                    "insert into verbo_janga.escalas (id, data, culto, funcao, voluntario, voluntario_id, ordem) "
                    "values (%s, %s, %s, %s, %s, %s, %s) on conflict (id) do update set "
                    "data = excluded.data, culto = excluded.culto, funcao = excluded.funcao, "
                    "voluntario = excluded.voluntario, voluntario_id = excluded.voluntario_id, ordem = excluded.ordem",
                    changes,
                )
