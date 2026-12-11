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
