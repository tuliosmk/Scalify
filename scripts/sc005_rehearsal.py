"""Ensaiar vínculos do SC-005 em memória usando um estado completo do Scalify."""

from collections import Counter
from copy import deepcopy

CHURCH_ID = 'verbo-da-vida-janga'
DEPARTMENT_ID = 'midia'
ROLE_MAP = {'owner': 'admin', 'admin': 'admin', 'supervisor': 'supervisor', 'volunteer': 'volunteer'}


def rehearse_profiles(state, leader_ids=(), base_skills=()):
    """Retorna uma cópia enriquecida e contagens, sem alterar a origem."""
    users = state['users']
    assignments = state['rows']
    accounts = {user['id']: user for user in users}
    if len(accounts) != len(users):
        raise ValueError('Há contas com identificador duplicado.')
    if any(user['role'] not in ROLE_MAP for user in users):
        raise ValueError('Há um perfil legado sem mapeamento.')
    leaders = set(leader_ids)
    if any(account_id not in accounts or not accounts[account_id]['active'] for account_id in leaders):
        raise ValueError('Cada Líder indicado precisa ter uma conta ativa.')

    memberships = [
        {
            'account_id': user['id'],
            'role': role,
            'church_id': CHURCH_ID,
            'department_id': None if role == 'admin' else DEPARTMENT_ID,
            'active': user['active'],
        }
        for user in users
        for role in ([ROLE_MAP[user['role']], 'leader'] if user['id'] in leaders else [ROLE_MAP[user['role']]])
    ]
    catalogue = list(dict.fromkeys([
        *base_skills,
        *(row['role'] for row in assignments if row.get('role')),
        *(skill for user in users for skill in user.get('skills', [])),
    ]))
    scope = {
        'church': {'id': CHURCH_ID, 'name': 'Verbo da Vida Janga'},
        'department': {'id': DEPARTMENT_ID, 'church_id': CHURCH_ID, 'name': 'Mídia'},
        'owner_ids': [user['id'] for user in users if user['role'] == 'owner'],
        'memberships': memberships,
        'pilot_account_ids': sorted(leaders),
        'skill_catalogues': {DEPARTMENT_ID: catalogue},
        'skills': [
            {'account_id': user['id'], 'department_id': DEPARTMENT_ID, 'skill': skill}
            for user in users
            for skill in user.get('skills', [])
        ],
        'assignments': {row['id']: DEPARTMENT_ID for row in assignments},
    }
    if len(scope['assignments']) != len(assignments):
        raise ValueError('Há atribuições com identificador duplicado.')
    if 'sc005_scope' in state and state['sc005_scope'] != scope:
        raise ValueError('O ensaio anterior diverge dos vínculos calculados.')
    result = deepcopy(state)
    result['sc005_scope'] = deepcopy(scope)
    summary = {
        'contas': len(users),
        'perfis': dict(Counter(item['role'] for item in memberships)),
        'habilidades': len(scope['skills']),
        'atribuicoes': len(assignments),
        'atribuicoes_sem_conta': sum(not row.get('owner') for row in assignments),
        'atribuicoes_com_conta_desconhecida': sum(
            bool(row.get('owner')) and row['owner'] not in accounts for row in assignments
        ),
        'confirmacoes': sum(bool(row.get('confirmation')) for row in assignments),
        'trocas': len(state['requests']),
    }
    return result, summary


def rehearse_for_login(state, leader_login, base_skills=()):
    """Localiza uma conta administrativa ativa e retorna somente o relatório."""
    matches = [
        user for user in state['users']
        if user['login'].casefold() == leader_login.strip().casefold()
    ]
    if len(matches) != 1 or not matches[0]['active'] or matches[0]['role'] not in ('owner', 'admin'):
        raise ValueError('Informe uma conta administrativa ativa e única para o piloto.')
    candidate = matches[0]
    migrated, summary = rehearse_profiles(state, [candidate['id']], base_skills)
    scope = migrated.pop('sc005_scope')
    source_without_scope = {key: value for key, value in state.items() if key != 'sc005_scope'}
    if migrated != source_without_scope or summary['atribuicoes_com_conta_desconhecida']:
        raise ValueError('A reconciliação encontrou divergências no estado ou nos vínculos.')
    return summary | {
        'perfis_da_conta_piloto': [
            membership['role'] for membership in scope['memberships']
            if membership['account_id'] == candidate['id']
        ],
        'habilidades_no_catalogo': len(scope['skill_catalogues'][DEPARTMENT_ID]),
        'estado_preservado': True,
    }


def main():
    import argparse
    import json
    import os
    import sys
    from pathlib import Path

    parser = argparse.ArgumentParser(description='Confere e, com --apply, ativa o escopo SC-005 no banco de staging.')
    parser.add_argument('--leader-login', required=True)
    sources = parser.add_mutually_exclusive_group(required=True)
    sources.add_argument('--snapshot', type=Path, help='Cópia JSON isolada do estado completo.')
    sources.add_argument('--staging', action='store_true', help='Leitura do Supabase Scalify-testes.')
    parser.add_argument('--apply', action='store_true', help='Grava somente os vínculos no banco de staging.')
    args = parser.parse_args()
    if args.apply and not args.staging:
        parser.error('--apply exige --staging.')

    try:
        if args.snapshot:
            with args.snapshot.open(encoding='utf-8') as source:
                summary = rehearse_for_login(json.load(source), args.leader_login)
        else:
            from psycopg import connect
            from psycopg.conninfo import conninfo_to_dict
            from psycopg.types.json import Jsonb

            dsn = os.environ.get('VERBO_JANGA_DATABASE_URL')
            if not dsn:
                raise ValueError('A conexão de staging precisa estar configurada no ambiente.')
            target = conninfo_to_dict(dsn)
            ref = 'xdikwkqufwbmpbqqtrms'
            if (ref not in target.get('host', '').split('.')
                    and not target.get('user', '').endswith('.' + ref)):
                raise ValueError('O destino precisa ser o projeto Scalify-testes.')
            with connect(dsn, sslmode='verify-full', connect_timeout=8) as connection:
                if not args.apply:
                    connection.execute('set transaction isolation level repeatable read, read only')
                connection.execute("set local statement_timeout = '8s'")
                statement = 'select dados from verbo_janga.estado where id=1'
                record = connection.execute(statement + (' for update' if args.apply else '')).fetchone()
                if record is None:
                    raise ValueError('O estado de staging não está inicializado.')
                baseline = record[0]
                state = dict(baseline)
                metadata = state.pop('assignment_metadata', {})
                rows = connection.execute(
                    'select id, data::text, culto, funcao, voluntario, voluntario_id '
                    'from verbo_janga.escalas order by ordem, id'
                ).fetchall()
                keys = ('id', 'date', 'event', 'role', 'name', 'owner')
                state['rows'] = [dict(zip(keys, row), **metadata.get(row[0], {})) for row in rows]
                summary = rehearse_for_login(state, args.leader_login)
                if args.apply and 'sc005_scope' not in state:
                    pilot = next(user for user in state['users']
                                 if user['login'].casefold() == args.leader_login.strip().casefold())
                    prepared, _ = rehearse_profiles(state, [pilot['id']])
                    written = connection.execute(
                        "update verbo_janga.estado set dados = jsonb_set(dados, '{sc005_scope}', %s) "
                        "where id=1 and not dados ? 'sc005_scope' returning dados - 'sc005_scope'",
                        (Jsonb(prepared['sc005_scope']),),
                    ).fetchone()
                    if written != (baseline,):
                        raise ValueError('O estado legado divergiu durante a gravação.')
                    relational = connection.execute(
                        "select dados = (select dados from verbo_janga.estado where id=1) "
                        "from scalify_rel.estado_recomposto where id=1"
                    ).fetchone()
                    if relational != (True,):
                        raise ValueError('O espelho relacional não confirmou a migração.')
                    summary['ativado'] = True
    except (OSError, KeyError, ValueError) as error:
        print(f'Ensaio interrompido ({type(error).__name__}). Confira a origem e o login do piloto.', file=sys.stderr)
        return 1

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
