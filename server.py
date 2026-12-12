import argparse
import base64
import csv
import hashlib
import io
import json
import os
import re
import secrets
from urllib.parse import urlsplit
import sqlite3
import unicodedata
from contextlib import closing
from datetime import date, datetime
from difflib import get_close_matches
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo
from uuid import UUID

import avatar_store
from church_identity import bind_verified_identity, login_email, register_account_profile
from onboarding_invite_mail import send_invite_email
from municipality_catalog import canonical_municipality
from church_onboarding import check_volunteer_invite, OnboardingError, accept_volunteer_invite, create_church, create_department, issue_volunteer_invite
from church_profiles import church_profiles, published_schedule
from onboarding_auth import OnboardingAuthError, email_login, verify_onboarding_login, password_login, update_password
import notifications

ROOT = Path(__file__).resolve().parent
COOKIE = 'vj_session'
TENANT_COOKIE = 'scalify_tenant'
ROLES = ('Redação', 'Foto', 'Vídeo', 'Vídeo Reels', 'Vídeo TV', 'Designer', 'Supervisão')
ASSETS = {'/comecar': ('church-onboarding.html', 'text/html'),
          '/igreja': ('church-onboarding.html', 'text/html'),
          '/church-onboarding.css': ('church-onboarding.css', 'text/css'),
          '/church-onboarding.js': ('church-onboarding.js', 'text/javascript'),
          '/municipality-select.js': ('municipality-select.js', 'text/javascript'),
          '/municipios-ibge.json': ('municipios-ibge.json', 'application/json'),
          '/previa-perfis': ('previa-perfis.html', 'text/html'),
          '/previa-perfis.css': ('previa-perfis.css', 'text/css'),
          '/previa-perfis.js': ('previa-perfis.js', 'text/javascript'),
          '/scalify-icone-01.svg': ('scalify-icone-01.svg', 'image/svg+xml'),
          '/scalify-tokens.css': ('scalify-tokens.css', 'text/css'),
          '/scalify-logo-01.svg': ('assets/scalify-logo-01.svg', 'image/svg+xml'),
          '/scalify-logo-dark.svg': ('assets/scalify-logo-dark.svg', 'image/svg+xml'),
          '/manrope.woff2': ('assets/manrope.woff2', 'font/woff2'),
          '/inter.woff2': ('assets/inter.woff2', 'font/woff2'),
          '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json'),
          '/pwa.js': ('pwa.js', 'text/javascript'),
          '/sw.js': ('sw.js', 'text/javascript'),
          '/scalify-192.png': ('scalify-192.png', 'image/png'),
          '/scalify-512.png': ('scalify-512.png', 'image/png'),
          '/': ('index.html', 'text/html'), '/style.css': ('style.css', 'text/css'),
          '/app.js': ('app.js', 'text/javascript')}


def tenant_cookie_age(token):
    """Use the remaining provider token lifetime; verification happens at the gateway."""
    if not isinstance(token, str) or len(token) > 3500 or re.fullmatch(r'[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', token) is None:
        return 0
    try:
        payload = token.split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        return max(0, min(3600, int(claims['exp'] - datetime.now().timestamp())))
    except (ValueError, KeyError, TypeError, OverflowError):
        return 0


class Problem(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def normalize(value):
    return ''.join(ch for ch in unicodedata.normalize('NFD', str(value).casefold().strip())
                   if not unicodedata.combining(ch))


def clean(value):
    return ' '.join(str(value or '').split())


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()


ADMIN_ROLES = {'owner', 'admin'}
TEAM_ROLES = {'volunteer', 'supervisor'}


def assigned_account(users, name):
    matches = [u['id'] for u in users if normalize(u['name']) == normalize(name)]
    return matches[0] if len(matches) == 1 else None


def account(name, login, password, role):
    name, login = clean(name), clean(login).casefold()
    if not name or len(name) > 120 or not re.fullmatch(r'[\w.@+-]{2,100}', login):
        raise Problem('Informe nome completo e um usuário válido.')
    if not 8 <= len(password) <= 128 or role not in ADMIN_ROLES | TEAM_ROLES:
        raise Problem('Use uma senha de 8 a 128 caracteres e selecione o perfil.')
    salt = secrets.token_hex(16)
    return dict(id=secrets.token_hex(12), name=name, login=login, role=role, active=True,
                salt=salt, hash=password_hash(password, salt))


def end_account_sessions(state, account_id):
    for key, session in list(state['sessions'].items()):
        if session['user'] == account_id:
            del state['sessions'][key]
            state['drafts'].pop(key, None)


def set_account_password(user, password):
    if not isinstance(password, str) or not 8 <= len(password) <= 128 or not password.strip():
        raise Problem('Use uma senha de 8 a 128 caracteres.')
    salt = secrets.token_hex(16)
    user.update(salt=salt, hash=password_hash(password, salt))


def public(user):
    return {key: user[key] for key in ('id', 'name', 'login', 'role', 'active')} | {'skills': user.get('skills', []),
        'must_change_password': bool(user.get('must_change_password'))}


def parse_date(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()[:10]
    value = clean(value)
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        return datetime.strptime(value, '%d/%m/%Y').date().isoformat()


def text_rows(text):
    text = text.strip().lstrip('\ufeff')
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        return []
    if all(line.startswith('|') for line in lines):
        return [[re.sub(r'^\*\*(.*?)\*\*$', r'\1', cell.strip()) for cell in line.strip('|').split('|')] for line in lines
                if not re.fullmatch(r'[|\s:\-]+', line)]
    for delimiter in ('\t', ';', ','):
        if delimiter in lines[0]:
            return list(csv.reader(io.StringIO(text), delimiter=delimiter, strict=True))

    # Formato de chat com cabeçalho por culto e uma linha por função.
    rows = []
    current = None
    for number, line in enumerate(lines, 1):
        line = line.replace('*', '').replace('_', '').strip()
        day = re.search(r'\b(\d{1,2}/\d{1,2}/\d{4}|\d{4}-\d\d-\d\d)\b', line)
        if day:
            event = clean(line[day.end():]).strip(' —–-•:|')
            current = (day.group(), event)
            continue
        if current and not current[1]:
            current = (current[0], re.sub(r'^\W+', '', line))
            continue
        assignment = re.match(r'^\W*(\w[^:–—]*?)\s*(?::|\s[-–—]\s)\s*(.+)$', line)
        if not current or not assignment:
            raise Problem(f'Linha {number} do texto sem data, turno ou função reconhecível.')
        rows.append([*current, *assignment.groups()])
    if not rows:
        raise Problem('O texto não contém atribuições.')
    return rows


def excel_rows(filename, data, sheet):
    extension = Path(filename).suffix.lower()
    if extension == '.xlsx':
        from openpyxl import load_workbook
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        try:
            if sheet is None and len(book.sheetnames) > 1:
                return {'sheets': book.sheetnames}
            return list(book[sheet or book.sheetnames[0]].values)
        finally:
            book.close()
    if extension == '.xls':
        import xlrd
        book = xlrd.open_workbook(file_contents=data)
        if sheet is None and book.nsheets > 1:
            return {'sheets': book.sheet_names()}
        tab = book.sheet_by_name(sheet) if sheet else book.sheet_by_index(0)
        return [[xlrd.xldate_as_datetime(cell.value, book.datemode)
                 if cell.ctype == xlrd.XL_CELL_DATE else cell.value
                 for cell in tab.row(index)] for index in range(tab.nrows)]
    if extension == '.txt':
        if data.startswith((b'\xff\xfe', b'\xfe\xff')):
            return text_rows(data.decode('utf-16'))
        try:
            return text_rows(data.decode('utf-8-sig'))
        except UnicodeDecodeError:
            return text_rows(data.decode('cp1252'))
    raise Problem('Selecione um arquivo Excel (.xlsx ou .xls) ou TXT.')


def validate(rows, users):
    rows = [row for row in rows if any(clean(value) for value in row)]
    if not rows:
        raise Problem('Inclua pelo menos uma atribuição.')
    aliases = ({'data'}, {'turno', 'culto', 'evento', 'culto ou turno'},
               {'funcao', 'subdepartamento'}, {'voluntario', 'nome', 'pessoa'})
    columns = [next((i for i, value in enumerate(rows[0]) if normalize(value) in options), None)
               for options in aliases]
    has_header = columns[0] is not None
    if has_header and None in columns:
        raise Problem('Use os cabeçalhos Data, Turno, Função (ou Subdepartamento) e Voluntário.')
    roles = {normalize(role): role for role in ROLES}
    result, seen, errors = [], set(), []
    for number, values in enumerate(rows[has_header:], 1 + has_header):
        if not any(clean(value) for value in values):
            continue
        try:
            if has_header:
                values = [values[index] for index in columns]
            elif len(values) == 5 and normalize(values[2]) == 'midia':
                values = [*values[:2], *values[3:]]
            day, event, role, name = values
            day = parse_date(day)
            event, role, name = map(clean, (event, role, name))
            if not all(0 < len(value) <= 120 for value in (event, role, name)):
                raise ValueError
            role = roles.get(normalize(role), role)
        except (IndexError, ValueError, TypeError):
            errors.append(number)
            continue
        key = (day, normalize(event), normalize(role), normalize(name))
        if key in seen:
            errors.append(number)
            continue
        seen.add(key)
        result.append(dict(date=day, event=event, role=role, name=name,
                           owner=assigned_account(users, name)))
    if errors:
        raise Problem('Verifique os campos ou duplicidades nas linhas ' +
                      ', '.join(map(str, errors[:12])) + '.')
    if not result:
        raise Problem('Inclua pelo menos uma atribuição.')
    return result


def initialize(db, demo):
    with closing(sqlite3.connect(db)) as connection, connection:
        connection.execute('CREATE TABLE IF NOT EXISTS app (id INTEGER PRIMARY KEY, state TEXT)')
        if connection.execute('SELECT 1 FROM app WHERE id=1').fetchone():
            return
        state = new_state(demo)
        connection.execute('INSERT INTO app VALUES (1, ?)', (json.dumps(state),))


def new_state(demo):
    if demo:
        from getpass import getpass
        demo_password = os.environ.get('SCALIFY_DEMO_PASSWORD') or getpass('Senha das contas de demonstração: ')
        users = [account('Admin de teste', 'admin', demo_password, 'admin'),
                 account('Rebeca Pimentel', 'rebeca', demo_password, 'volunteer'),
                 account('Cassia Angela', 'cassia', demo_password, 'volunteer')]
        source = json.loads((ROOT / 'sample.json').read_text(encoding='utf-8'))
        rows = validate([[r['date'], r['event'], r['role'], r['name']] for r in source], users)
        for row in rows:
            row['id'] = secrets.token_hex(12)
    else:
        from getpass import getpass
        users = [account('Administrador', input('Usuário inicial: '),
                         getpass('Senha inicial: '), 'admin')]
        rows = []
    return dict(users=users, rows=rows, requests=[], sessions={}, drafts={}, demo=demo)


def import_person_id(name):
    return hashlib.sha256(normalize(name).encode()).hexdigest()


def import_people(state, rows):
    people = dict(state.get('import_people', {}))
    for row in rows:
        if not row['owner']:
            key = import_person_id(row['name'])
            people.setdefault(key, {'id': key, 'name': row['name'], 'account_id': None})
    return people


def assignment_key(row):
    return [row[key] for key in ('date', 'event', 'role', 'name')]


def import_key(row):
    return (row['date'], *(normalize(row[key]) for key in ('event', 'role', 'name')))


def import_plan(incoming, rows, requests, today):
    by_id = {row['id']: row for row in rows}
    published, originals, slots = {}, {}, {}
    for row in rows:
        key = import_key(row)
        published[key] = row
        slots.setdefault(key[:3], []).append(row)
        if source := row.get('manual_source'):
            originals[(source[0], *(normalize(value) for value in source[1:]))] = row
    for request in requests:
        if request['status'] == 'approved' and request['row']['id'] in by_id:
            originals[import_key(request['row'])] = by_id[request['row']['id']]
    plan = []
    for row in incoming:
        key = import_key(row)
        if row['date'] < today:
            plan.append(dict(row, kind='past'))
            continue
        candidates = slots.get(key[:3], [])
        current = published.get(key) or originals.get(key) or next(
            (candidate for candidate in candidates if row['owner'] and candidate['owner'] == row['owner']), None)
        if current:
            plan.append(dict(row, kind='same', current_id=current['id'], current=current['name'], cancelled=bool(current.get('cancelled'))))
        elif candidates:
            plan.append(dict(row, kind='conflict', targets=[
                {k: candidate[k] for k in ('id', 'name')}
                | {'cancelled': bool(candidate.get('cancelled')), 'confirmed': bool(candidate.get('confirmation'))}
                for candidate in candidates]))
        else:
            plan.append(dict(row, kind='new'))
    return plan


def apply_import(state, plan, decisions, actor):
    if not isinstance(decisions, dict):
        raise Problem('Confira as decisões da prévia.')
    if set(decisions) - {str(i) for i, row in enumerate(plan) if row['kind'] == 'conflict'}:
        raise Problem('Revise as divergências antes de publicar.', 409)
    rows = state['rows']
    existing = {row['id']: row for row in rows}
    replacements, additions, changes = {}, [], []
    for index, entry in enumerate(plan):
        kind = entry['kind']
        if kind in ('past', 'same'):
            continue
        decision = decisions.get(str(index), 'keep') if kind == 'conflict' else 'add'
        if decision == 'keep':
            continue
        row = {key: entry[key] for key in ('date', 'event', 'role', 'name', 'owner')}
        if decision == 'add':
            additions.append(dict(row, id=secrets.token_hex(12)))
            continue
        if decision not in {target['id'] for target in entry['targets']} or decision in replacements:
            raise Problem('Escolha uma atribuição diferente para cada substituição.')
        previous = existing[decision]
        replacement = dict(previous)
        replacement.setdefault('manual_source', assignment_key(previous))
        assign(replacement, row['owner'], row['name'])
        replacements[decision] = replacement
        changes.append(dict(id=decision, previous=previous['owner'], previous_name=previous['name'],
                            account_id=row['owner'], name=row['name']))
    if not replacements and not additions:
        return dict(added=0, replaced=0)
    updated = [replacements.get(row['id'], row) for row in rows] + additions
    changed = set(replacements) | {row['id'] for row in additions}
    identities = {}
    for row in updated:
        slot = import_key(row)[:3]
        keys = [slot + ('name', normalize(row['name']))]
        if row['owner']:
            keys.append(slot + ('owner', row['owner']))
        for key in keys:
            ids = identities.setdefault(key, [])
            if ids and (row['id'] in changed or any(i in changed for i in ids)):
                raise Problem('A revisão deixaria a mesma pessoa duas vezes na mesma função e turno.', 409)
            ids.append(row['id'])
    state['rows'] = updated
    state['revision'] = state.get('revision', 0) + 1
    if changes:
        state.setdefault('assignment_edits', []).append(dict(
            actor=actor, at=datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat(),
            source='import', changes=changes))
        for request in state['requests']:
            if request['status'] == 'open' and request['row']['id'] in replacements:
                request['status'] = 'outdated'
    return dict(added=len(additions), replaced=len(replacements))


def assignment_version(row):
    return row.get('assignment_version', row['id'])


def assign(row, account_id, name):
    if (row['owner'], row['name']) != (account_id, name):
        row.update(owner=account_id, name=name, assignment_version=secrets.token_hex(12))
        row.pop('confirmation', None)


def direct_review_issue(item, rows, today):
    command = item['command']
    pairs = [('id', 'version'), ('swap_id', 'swap_version')] if command.get('swap_id') else [('id', 'version')]
    for id_key, version_key in pairs:
        row = rows.get(command.get(id_key))
        if not row:
            return 'Uma atribuição foi removida da escala.'
        if row.get('cancelled'):
            return 'Uma atividade foi cancelada.'
        if row['date'] < today:
            return 'A data de uma atribuição já passou.'
        if assignment_version(row) != command.get(version_key):
            return 'Uma atribuição foi alterada depois do pedido.'
    return None


def visible_direct_reviews(state, user, admin, today):
    rows = {row['id']: row for row in state['rows']}
    result = []
    for item in state.get('direct_reviews', []):
        if not admin and item['requester'] != user['id']:
            continue
        entry = {key: value for key, value in item.items() if key != 'command'}
        if item['status'] == 'pending':
            reason = direct_review_issue(item, rows, today)
            if reason:
                entry.update(status='outdated', reason=reason)
        result.append(entry)
    return result


def edit_assignments(state, user, data, today, approver=None):
    rows = {row['id']: row for row in state['rows']}
    row = rows.get(data.get('id'))
    if not row or assignment_version(row) != data.get('version'):
        raise Problem('A atribuição mudou. Atualize a página e tente novamente.', 409)
    if row.get('cancelled'):
        raise Problem('Reative esta atividade antes de editar a atribuição.', 409)
    if row['date'] < today:
        raise Problem('Só é possível editar atribuições de hoje ou de datas futuras.', 409)
    other_id = data.get('swap_id')
    if other_id:
        other = rows.get(other_id)
        if not other or other is row or assignment_version(other) != data.get('swap_version'):
            raise Problem('A outra atribuição mudou. Atualize a página e tente novamente.', 409)
        if other.get('cancelled'):
            raise Problem('A outra atividade foi cancelada.', 409)
        if other['date'] < today:
            raise Problem('Só é possível trocar atribuições de hoje ou de datas futuras.', 409)
        if row['owner'] == other['owner']:
            raise Problem('Selecione duas pessoas diferentes.', 409)
        changes = [(row, other['owner'], other['name']), (other, row['owner'], row['name'])]
    else:
        target = next((u for u in state['users'] if u['active'] and u['id'] == data.get('account_id')), None)
        if not target:
            raise Problem('Selecione uma conta ativa.')
        changes = [(row, target['id'], target['name'])]
    active_accounts = {u['id']: u for u in state['users'] if u['active']}
    for assignment, account_id, _ in changes:
        candidate = active_accounts.get(account_id)
        if not candidate or normalize(assignment['role']) not in {normalize(skill) for skill in candidate.get('skills', [])}:
            raise Problem('Cada voluntário precisa estar ativo e ter a habilidade exigida pela função que vai assumir.', 409)
    changed_ids = {r['id'] for r, _, _ in changes}
    occupied = {(r['date'], normalize(r['event']), normalize(r['role']), r['owner'])
                for r in rows.values() if r['id'] not in changed_ids and not r.get('cancelled')}
    for r, account_id, _ in changes:
        slot = (r['date'], normalize(r['event']), normalize(r['role']), account_id)
        if slot in occupied:
            raise Problem('Este voluntário já está nesta função no mesmo culto.', 409)
        occupied.add(slot)
    involved = any(user['id'] in (r['owner'], account_id) for r, account_id, _ in changes)
    if involved and not approver:
        queue = state.setdefault('direct_reviews', [])
        command = {key: data.get(key) for key in ('id', 'version', 'swap_id', 'swap_version', 'account_id')}
        if any(item['status'] == 'pending' and item['command'] == command for item in queue):
            raise Problem('Esta alteração já aguarda aprovação.', 409)
        queue.append(dict(id=secrets.token_hex(12), requester=user['id'], requested_by=user['name'],
                          command=command, status='pending',
                          changes=[dict(date=r['date'], event=r['event'], role=r['role'],
                                        before=r['name'], after=name) for r, _, name in changes]))
        return {'pending': True}
    edited = []
    for r, account_id, name in changes:
        if (r['owner'], r['name']) == (account_id, name):
            continue
        r.setdefault('manual_source', assignment_key(r))
        edited.append(dict(id=r['id'], date=r['date'], event=r['event'], role=r['role'],
                           previous=r['owner'], previous_name=r['name'], account_id=account_id, name=name))
        assign(r, account_id, name)
    if edited:
        state.setdefault('assignment_edits', []).append(dict(
            actor=user['id'], approved_by=approver, at=datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat(), changes=edited))
        state['revision'] = state.get('revision', 0) + 1
        edited_ids = {item['id'] for item in edited}
        for request in state['requests']:
            if request['status'] == 'open' and request['row']['id'] in edited_ids:
                request['status'] = 'outdated'
    return {}


def change_activity_status(state, user, data, today, cancel):
    row = next((r for r in state['rows'] if r['id'] == data.get('id')), None)
    if not row or assignment_version(row) != data.get('version'):
        raise Problem('A atividade mudou. Atualize a página e tente novamente.', 409)
    if row['date'] < today:
        raise Problem('Só é possível alterar atividades de hoje ou de datas futuras.', 409)
    if bool(row.get('cancelled')) == cancel:
        return
    if not cancel and row['owner'] and any(
        other is not row and not other.get('cancelled') and other['owner'] == row['owner']
        and other['date'] == row['date'] and normalize(other['event']) == normalize(row['event'])
        and normalize(other['role']) == normalize(row['role']) for other in state['rows']
    ):
        raise Problem('Este voluntário já está nesta função no mesmo culto.', 409)
    at = datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat()
    row.setdefault('manual_source', assignment_key(row))
    row['assignment_version'] = secrets.token_hex(12)
    row.pop('confirmation', None)
    if cancel:
        row['cancelled'] = True
        for request in state['requests']:
            if request['status'] == 'open' and request['row']['id'] == row['id']:
                request['status'] = 'cancelled'
    else:
        row.pop('cancelled', None)
    state.setdefault('activity_status_changes', []).append(dict(
        id=row['id'], date=row['date'], event=row['event'], role=row['role'], actor=user['id'],
        at=at, action='cancelled' if cancel else 'restored'))
    state['revision'] = state.get('revision', 0) + 1


def resolve_person(person, target, rows):
    person['account_id'] = target['id']
    person['requested'] = False
    target['skills'] = list(dict.fromkeys([*target.get('skills', []), *person.get('skills', [])]))
    if not target.get('email') and person.get('email'):
        target['email'] = person['email']
    for row in rows:
        if not row['owner'] and import_person_id(row['name']) == person['id']:
            assign(row, target['id'], row['name'])


def import_review(rows, people, users):
    names = {}
    for user in users:
        if user['active']:
            names.setdefault(normalize(user['name']), []).append(public(user))
    pending = {}
    for row in rows:
        key = import_person_id(row['name'])
        record = people.get(key)
        if row['owner'] or (record and record['account_id']):
            continue
        matches = get_close_matches(normalize(row['name']), names, n=3, cutoff=.65)
        pending.setdefault(key, {'name': row['name'], 'suggestions': [
            u['name'] + ' (@' + u['login'] + ')' for match in matches for u in names[match]
        ][:3]})
    return list(pending.values())


def release_notes():
    markdown = (ROOT / 'CHANGELOG.md').read_text(encoding='utf-8')
    return [dict(version=entry[0], notes=[line[2:] for line in entry[1].splitlines() if line.startswith('- ')])
            for entry in re.findall(r'^## (\d+\.\d+\.\d+)\s*\n(.*?)(?=^## |\Z)', markdown, re.M | re.S)]


def sc005_granted_profiles(state, account_id):
    return [
        {key: item[key] for key in ('church_id', 'department_id', 'role')}
        for item in state.get('sc005_scope', {}).get('memberships', [])
        if item['account_id'] == account_id and item['active']
    ]


def sc005_active_profile(state, user, session):
    profiles = sc005_granted_profiles(state, user['id'])
    saved = session.get('sc005_profile')
    return saved if saved in profiles else next((profile for profile in profiles if profile['role'] == 'admin'), profiles[0] if len(profiles) == 1 else None)


def sc005_visible_ids(state, profile):
    scope = state['sc005_scope']
    if not profile or profile['church_id'] != scope['church']['id']:
        return set(), set()
    department = profile['department_id']
    church_admin = profile['role'] == 'admin' and department is None
    row_ids = {
        row_id for row_id, row_department in scope['assignments'].items()
        if church_admin or (department is not None and department == row_department)
    }
    account_ids = {
        item['account_id'] for item in scope['memberships']
        if item['active'] and item['church_id'] == profile['church_id']
        and (church_admin or (department is not None and department == item['department_id']))
    }
    return row_ids, account_ids


def sc005_department_skills(state, account_id, department_id):
    return [
        item['skill'] for item in state['sc005_scope']['skills']
        if item['account_id'] == account_id and item['department_id'] == department_id
    ]


def sc005_can_edit_skills(state, profile, actor_id, target_id):
    if not profile or profile['role'] not in ('leader', 'supervisor'):
        return False
    if not profile['department_id']:
        return False
    if profile['role'] == 'supervisor' and actor_id == target_id:
        return True
    return any(
        member['church_id'] == profile['church_id']
        and member['department_id'] == profile['department_id']
        and (profile['role'] == 'leader' or member['role'] == 'volunteer')
        for member in sc005_granted_profiles(state, target_id)
    )


def sc005_can_approve_swap(state, profile, actor_id, row_id, requester_id, offerer_id):
    if not profile or profile['role'] not in ('leader', 'supervisor') or not profile['department_id']:
        return False
    scope = state['sc005_scope']
    if (scope['church']['id'] != profile['church_id']
            or scope['assignments'].get(row_id) != profile['department_id']):
        return False
    if not requester_id or not offerer_id or requester_id == offerer_id:
        return False
    if profile['role'] == 'supervisor' and actor_id in (requester_id, offerer_id):
        return False
    active_accounts = {user['id'] for user in state['users'] if user['active']}

    def eligible_participant(member_id):
        if member_id not in active_accounts:
            return False
        memberships = [member for member in sc005_granted_profiles(state, member_id)
                       if member['church_id'] == profile['church_id']]
        if any(member['department_id'] == profile['department_id']
               and (profile['role'] == 'leader' or member['role'] == 'volunteer')
               for member in memberships):
            return True
        # As contas fora do piloto ainda enviam ofertas pelo fluxo legado.
        return (
            profile['role'] == 'leader' and member_id == offerer_id
            and member_id not in scope.get('pilot_account_ids', [])
            and profile['department_id'] == scope['department']['id']
            and any(member['role'] == 'admin' and member['department_id'] is None for member in memberships)
            and bool(sc005_department_skills(state, member_id, profile['department_id']))
        )

    return eligible_participant(requester_id) and eligible_participant(offerer_id)


def action(path, data, state, token):
    users, rows, requests = (state[key] for key in ('users', 'rows', 'requests'))
    sessions = state['sessions']
    session = sessions.get(token)
    now = datetime.now().timestamp()
    user = next((u for u in users if u['active'] and session and session['expires'] > now
                 and u['id'] == session['user']), None)
    if path == 'login':
        login = clean(data.get('login')).casefold()
        candidate = next((u for u in users if u['login'] == login and u['active']), None)
        if not candidate or not secrets.compare_digest(candidate['hash'],
                password_hash(str(data.get('password', ''))[:128], candidate['salt'])):
            raise Problem('Usuário ou senha inválidos.', 401)
        previous_device = data.get('device')
        if isinstance(previous_device, str):
            devices = state.get('push_devices', {})
            if previous_device in devices and devices[previous_device]['account'] != candidate['id']:
                del devices[previous_device]
        for key in list(sessions):
            if sessions[key]['expires'] <= now or key == token:
                del sessions[key]
                state['drafts'].pop(key, None)
        token = secrets.token_urlsafe(32)
        sessions[token] = dict(user=candidate['id'], expires=now + 43200)
        return {'user': public(candidate)}, token
    if path == 'state' and not user:
        return {'user': None, 'demo': state['demo']}, None
    if not user:
        raise Problem('Entre novamente para continuar.', 401)
    if user.get('must_change_password'):
        if path == 'state':
            return {'user': public(user)}, None
        if path == 'change_initial_password':
            password = data.get('password')
            if not isinstance(password, str) or not 8 <= len(password) <= 128:
                raise Problem('Use uma senha de 8 a 128 caracteres.')
            if secrets.compare_digest(user['hash'], password_hash(password, user['salt'])):
                raise Problem('Escolha uma senha diferente da temporária.')
            set_account_password(user, password)
            user.pop('must_change_password', None)
            end_account_sessions(state, user['id'])
            replacement_token = secrets.token_urlsafe(32)
            sessions[replacement_token] = dict(user=user['id'], expires=now + 43200)
            return {}, replacement_token
        if path != 'logout':
            raise Problem('Crie sua nova senha para continuar.', 403)
    scope = state.get('sc005_scope', {})
    scoped = bool(scope) and user['id'] in scope.get('pilot_account_ids', [])
    if path in ('profile_options', 'select_profile'):
        if not scoped:
            if path == 'select_profile':
                raise Problem('A seleção de perfil não está habilitada para esta conta.', 403)
            return {'profiles': [], 'active': None}, None
        profiles = {
            (item['church_id'], item['department_id'], item['role']): item
            for item in sc005_granted_profiles(state, user['id'])
        }
        if path == 'select_profile':
            church_id = data.get('church_id')
            department_id = data.get('department_id')
            role = data.get('role')
            if not isinstance(church_id, str) or not isinstance(role, str) or (
                department_id is not None and not isinstance(department_id, str)
            ):
                raise Problem('Informe um perfil válido.')
            selection = profiles.get((church_id, department_id, role))
            if selection is None:
                raise Problem('Este perfil não está disponível para sua conta.', 403)
            if session.get('sc005_profile') != selection:
                state['drafts'].pop(token, None)
            session['sc005_profile'] = selection
        active = sc005_active_profile(state, user, session)
        return {'profiles': list(profiles.values()), 'active': active}, None
    active_profile = sc005_active_profile(state, user, session) if scoped else None
    profile_role = active_profile['role'] if active_profile else None
    owner = user['role'] == 'owner' and (not scoped or profile_role == 'admin')
    admin = profile_role == 'admin' if scoped else user['role'] in ADMIN_ROLES
    supervisor = profile_role == 'supervisor' if scoped else user['role'] == 'supervisor'
    leader = profile_role == 'leader'
    can_import = leader if scoped else admin
    can_confirm = profile_role in ('leader', 'supervisor', 'volunteer') if scoped else True
    can_bootstrap_owner = (user['role'] == 'admin'
        and not any(u['role'] == 'owner' for u in users)
        and sum(u['role'] == 'admin' and u['active'] for u in users) == 1)
    people = import_people(state, rows) if admin or supervisor or leader else {}
    today = datetime.now(ZoneInfo('America/Sao_Paulo')).date().isoformat()
    visible_row_ids, visible_account_ids = (
        sc005_visible_ids(state, active_profile) if scoped else (None, None)
    )

    def visible_inbox():
        items = notifications.inbox(state, user['id'])
        if not scoped:
            return items
        visible_swap_ids = {request['id'] for request in requests
                            if request['row']['id'] in visible_row_ids}
        return [item for item in items if item.get('row') in visible_row_ids
                and (not item.get('swap_request') or item['swap_request'] in visible_swap_ids)]

    if path == 'skill_catalogue':
        if not scoped or not leader:
            raise Problem('Apenas o Líder pode alterar o catálogo do departamento.', 403)
        scope = state['sc005_scope']
        department_id = active_profile['department_id']
        if scope['church']['id'] != active_profile['church_id'] or department_id not in scope['skill_catalogues']:
            raise Problem('O catálogo do departamento está indisponível.', 404)
        catalogue = scope['skill_catalogues'][department_id]
        operation = data.get('operation')
        if operation not in ('create', 'rename', 'delete'):
            raise Problem('Selecione uma ação válida para o catálogo.')
        name = clean(data.get('name'))
        previous = clean(data.get('previous'))
        if operation != 'delete' and not 0 < len(name) <= 100:
            raise Problem('Informe um nome de habilidade com até 100 caracteres.')
        existing = next((skill for skill in catalogue if normalize(skill) == normalize(name)), None)
        if operation == 'create':
            if existing:
                raise Problem('Já existe uma habilidade com este nome.', 409)
            catalogue.append(name)
        else:
            current = next((skill for skill in catalogue if normalize(skill) == normalize(previous)), None)
            if current is None:
                raise Problem('A habilidade não está mais no catálogo.', 409)
            if operation == 'rename' and existing and existing != current:
                raise Problem('Já existe uma habilidade com este nome.', 409)
            key = normalize(current)
            used_by_people = any(item['department_id'] == department_id and normalize(item['skill']) == key
                                 for item in scope['skills'])
            used_in_assignments = any(row['id'] in visible_row_ids and normalize(row['role']) == key for row in rows)
            if used_by_people or used_in_assignments:
                raise Problem('Esta habilidade está vinculada a pessoas ou escalas.', 409)
            if operation == 'delete':
                catalogue.remove(current)
            else:
                catalogue[catalogue.index(current)] = name
        return {'skills': catalogue}, None

    if path == 'set_theme':
        theme = data.get('theme')
        if theme not in ('Pure', 'Forest', 'Lavender', 'Blossom', 'Midnight', 'Sage'):
            raise Problem('Selecione um tema disponível.')
        user['theme'] = theme
        return {}, None
    if path == 'state':
        scope = state.get('sc005_scope', {})
        department = scope.get('department', {})
        profiles = sc005_granted_profiles(state, user['id']) if scoped else []
        for profile in profiles:
            profile['department_name'] = department.get('name') if profile['department_id'] == department.get('id') else None
        visible_rows, visible_users, visible_requests = rows, users, requests
        if scoped:
            visible_rows = [row for row in rows if row['id'] in visible_row_ids]
            visible_users = [target for target in users if target['id'] in visible_account_ids]
            people = import_people({}, visible_rows) if admin or supervisor or leader else {}
            visible_requests = [
                dict(request, offers=[
                    dict(offer, can_approve=sc005_can_approve_swap(
                        state, active_profile, user['id'], request['row']['id'], request['owner'], offer['id']
                    ))
                    for offer in request.get('offers', [])
                ])
                for request in requests if request['row']['id'] in visible_row_ids
            ]
        def scoped_person(target):
            result = public(target)
            if scoped and active_profile and active_profile['department_id']:
                result['skills'] = sc005_department_skills(state, target['id'], active_profile['department_id'])
            if scoped:
                result['can_edit_skills'] = target['active'] and sc005_can_edit_skills(
                    state, active_profile, user['id'], target['id'])
            return result

        return dict(user=scoped_person(user), profiles=profiles, active_profile=active_profile,
                    profile_permissions={'import': can_import, 'confirm': can_confirm} if scoped else None, theme=user.get('theme'), notifications=visible_inbox(), rows=visible_rows, requests=visible_requests, today=today,
                    avatars={u['id']: u['avatar'] for u in visible_users if u['active'] and u.get('avatar')},
                    avatars_enabled=bool(avatar_store.credentials()[1]), releases=release_notes(), seen_release=user.get('seen_release'),
                    direct_reviews=[] if scoped else visible_direct_reviews(state, user, admin, today),
                    assignment_accounts=[{'id': u['id'], 'name': u['name'], 'skills': u.get('skills', [])} for u in visible_users if u['active']]
                    if admin or supervisor else [],
                    users=[scoped_person(u) | {'email': u.get('email', '')} for u in visible_users if admin or leader or (supervisor and (u['id'] == user['id'] or (scoped and sc005_can_edit_skills(state, active_profile, user['id'], u['id'])) or (not scoped and u['role'] == 'volunteer')))] if admin or supervisor or leader else [],
                    can_bootstrap_owner=can_bootstrap_owner,
                    pending_people=[person for person in people.values() if not person['account_id']],
                    linked_people=[person for person in people.values() if person['account_id']] if admin else [],
                    skills=scope.get('skill_catalogues', {}).get(active_profile['department_id'], []) if active_profile else (
                        [] if scoped else list(dict.fromkeys([*ROLES, *(r['role'] for r in rows), *(skill for u in users for skill in u.get('skills', []))])))), None
    if path == 'avatar':
        target = next((u for u in users if u['active'] and u['id'] == data.get('id')), None)
        if not target or not target.get('avatar') or (scoped and target['id'] not in visible_account_ids):
            raise Problem('Foto indisponível.', 404)
        return target['avatar'], None
    if path == 'set_avatar':
        if not avatar_store.credentials()[1]:
            raise Problem('O armazenamento de fotos ainda não está configurado.', 503)
        previous = user.get('avatar')
        if data.get('remove') is True:
            user.pop('avatar', None)
        else:
            try:
                content = avatar_store.prepare_image(data.get('image'))
            except ValueError as error:
                raise Problem(str(error)) from error
            name = user['id'] + '/' + secrets.token_hex(16) + '.jpg'
            avatar_store.storage_request('POST', avatar_store.object_path(name), content)
            user['avatar'] = name
        return {'previous': previous}, None
    if path == 'see_release':
        current = release_notes()[0]['version']
        if data.get('version') != current:
            raise Problem('Atualize a página para ver a versão atual.', 409)
        user['seen_release'] = current
        return {}, None
    if path == 'notifications':
        return {'items': visible_inbox()}, None
    if path == 'notification_read':
        for item in visible_inbox():
            if data.get('id') in (item['id'], 'all'):
                item['read'] = True
        return {}, None
    if path == 'push_device':
        device = data.get('device')
        enabled = isinstance(device, str) and state.get('push_devices', {}).get(device, {}).get('account') == user['id']
        return {'enabled': enabled}, None
    if path == 'push_config':
        return {'key': notifications.keypair(state)['public']}, None
    if path == 'push_subscribe':
        notifications.keypair(state)
        return {'device': notifications.subscribe(state, user['id'], data)}, None
    if path == 'push_unsubscribe':
        notifications.unsubscribe(state, user['id'], data.get('device'))
        return {}, None
    if path == 'logout':
        notifications.unsubscribe(state, user['id'], data.get('device'))
        del sessions[token]
        state['drafts'].pop(token, None)
        return {}, ''
    if scoped and path in ('preview', 'publish') and can_import:
        scope = state['sc005_scope']
        if (scope['church']['id'] != active_profile['church_id']
                or scope['department']['id'] != active_profile['department_id']
                or any(scope['assignments'].get(row['id']) != active_profile['department_id'] for row in rows)):
            raise Problem('A importação deste perfil precisa de uma escala isolada por departamento.', 403)
    if scoped and path in ('edit_assignment', 'cancel_event', 'cancel_assignment', 'restore_assignment',
                           'review_direct_change', 'reject', 'reject_offer') and profile_role == 'admin':
        raise Problem('O perfil Admin tem acesso de consulta às escalas e trocas.', 403)
    if path in ('preview', 'publish') and not can_import:
        raise Problem('Seu perfil ativo não pode importar ou publicar escalas.', 403)
    if path == 'confirm_assignment' and not can_confirm:
        raise Problem('Seu perfil ativo não pode confirmar atribuições.', 403)
    if scoped and path in ('request', 'offer') and not can_confirm:
        raise Problem('Seu perfil ativo não pode participar de trocas.', 403)
    if path in ('account', 'toggle', 'reject', 'reject_offer', 'associate_person', 'change_person_link') and not admin:
        raise Problem('Esta ação é exclusiva de administradores.', 403)
    if path == 'approve' and not scoped and not admin:
        raise Problem('Esta ação é exclusiva de administradores.', 403)
    if (path in ('person_details', 'pending_details', 'request_access') or (path == 'skills' and not scoped)) and not (admin or supervisor):
        raise Problem('Esta ação é exclusiva da administração e da supervisão.', 403)
    if path == 'edit_assignment':
        if not (admin or supervisor):
            raise Problem('Esta ação é exclusiva da administração e da supervisão.', 403)
        return edit_assignments(state, user, data, today), None
    elif path == 'review_direct_change':
        if not admin:
            raise Problem('Esta decisão é exclusiva de Admin ou Owner.', 403)
        item = next((entry for entry in state.get('direct_reviews', [])
                     if entry['id'] == data.get('id') and entry['status'] == 'pending'), None)
        if not item:
            raise Problem('Este pedido já foi decidido ou não existe.', 409)
        if item['requester'] == user['id'] and (not owner or data.get('decision') != 'approved'):
            raise Problem('Outro Admin ou Owner precisa decidir sobre este pedido.', 403)
        decision = data.get('decision')
        if decision not in ('approved', 'rejected'):
            raise Problem('Selecione uma decisão válida.')
        reason = direct_review_issue(item, {row['id']: row for row in rows}, today)
        if reason:
            item.update(status='outdated', reason=reason)
            return {'status': 'outdated'}, None
        if decision == 'approved':
            requester = next((u for u in users if u['id'] == item['requester'] and u['active']
                              and u['role'] in ADMIN_ROLES | {'supervisor'}), None)
            if not requester:
                raise Problem('O solicitante não possui mais acesso administrativo.', 409)
            edit_assignments(state, requester, item['command'], today, approver=user['id'])
        item.update(status=decision, decided_by=user['id'], decided_at=now)
        return {'status': decision}, None
    elif path == 'cancel_event':
        if not (admin or supervisor):
            raise Problem('Esta ação é exclusiva da administração e da supervisão.', 403)
        anchor = next((row for row in rows if row['id'] == data.get('id')), None)
        if not anchor or anchor['date'] < today:
            raise Problem('Selecione um evento de hoje ou de uma data futura.', 409)
        active_rows = [row for row in rows if row['date'] == anchor['date']
                       and row['event'] == anchor['event'] and not row.get('cancelled')]
        expected = {row['id']: assignment_version(row) for row in active_rows}
        if not active_rows or data.get('versions') != expected:
            raise Problem('O evento mudou. Atualize a página e confira as atribuições.', 409)
        for row in active_rows:
            change_activity_status(state, user, {'id': row['id'], 'version': expected[row['id']]}, today, True)
        return {'cancelled': len(active_rows)}, None
    elif path in ('cancel_assignment', 'restore_assignment'):
        if not (admin or supervisor):
            raise Problem('Esta ação é exclusiva da administração e da supervisão.', 403)
        change_activity_status(state, user, data, today, path == 'cancel_assignment')
    elif path == 'confirm_assignment':
        row = next((r for r in rows if r['id'] == data.get('id') and r['owner'] == user['id']), None)
        if not row or (scoped and row['id'] not in visible_row_ids):
            raise Problem('Você só pode confirmar suas próprias atribuições.', 403)
        if assignment_version(row) != data.get('version'):
            raise Problem('A atribuição mudou. Atualize a página e confira a escala.', 409)
        if row.get('cancelled'):
            raise Problem('Esta atividade foi cancelada.', 409)
        if row['date'] < today:
            raise Problem('A confirmação de escalas passadas foi encerrada.', 409)
        row.setdefault('confirmation', dict(
            account_id=user['id'], at=datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat()))
    elif path == 'change_person_link':
        person = people.get(data.get('person_id'))
        previous = data.get('previous_id')
        if not person or not previous or person['account_id'] != previous:
            raise Problem('O vínculo mudou. Atualize a página e tente novamente.', 409)
        new_id = data.get('id')
        target = next((u for u in users if u['id'] == new_id and u['active']), None)
        if new_id and (not target or new_id == previous):
            raise Problem('Selecione outra conta ativa.')
        approved_rows = {request['row']['id'] for request in requests if request['status'] == 'approved'}
        affected = [row for row in rows if row['owner'] == previous
                    and 'manual_source' not in row and row['id'] not in approved_rows and import_person_id(row['name']) == person['id']]
        if target:
            assignments = {(row['date'], normalize(row['event']), normalize(row['role']))
                           for row in rows if row['owner'] == new_id}
            for row in affected:
                key = (row['date'], normalize(row['event']), normalize(row['role']))
                if key in assignments:
                    raise Problem('A conta selecionada já tem a mesma função no turno. Revise a escala antes de trocar o vínculo.', 409)
                assignments.add(key)
        for row in affected:
            assign(row, new_id or None, row['name'])
        affected_ids = {row['id'] for row in affected}
        for request in requests:
            if request['status'] == 'open' and request['row']['id'] in affected_ids:
                request['status'] = 'outdated'
        person['account_id'] = new_id or None
        state['import_people'] = people
        state['revision'] = state.get('revision', 0) + 1
        return {'updated': len(affected)}, None
    elif path in ('associate_person', 'pending_details', 'request_access'):
        person = people.get(data.get('person_id'))
        if not person or person['account_id']:
            raise Problem('Esta pendência já foi resolvida ou não existe.', 409)
        if path == 'associate_person':
            target = next((u for u in users if u['id'] == data.get('id') and u['active']), None)
            if not target:
                raise Problem('Selecione uma conta ativa.')
            resolve_person(person, target, rows)
            state['revision'] = state.get('revision', 0) + 1
        elif path == 'request_access':
            person['requested'] = True
        else:
            if 'email' in data:
                email = clean(data['email'])
                if len(email) > 254 or (email and not re.fullmatch(r'[^\s@]+@[^\s@]+', email)):
                    raise Problem('Informe um e-mail válido.')
                person.update(email=email, reviewed=bool(data.get('reviewed')))
            elif 'skills' in data:
                skills = data['skills']
                available = {normalize(role): role for role in (*ROLES, *(r['role'] for r in rows))}
                available.update({normalize(role): role for u in users for role in u.get('skills', [])})
                if not isinstance(skills, list) or any(normalize(skill) not in available for skill in skills):
                    raise Problem('Selecione habilidades válidas.')
                person['skills'] = list(dict.fromkeys(available[normalize(skill)] for skill in skills))
            else:
                raise Problem('Informe os dados ou as habilidades.')
        state['import_people'] = people
    elif path == 'bootstrap_owner':
        if not can_bootstrap_owner:
            raise Problem('A inicialização requer o único administrador ativo de uma instalação sem Owner.', 403)
        user['role'] = 'owner'
    elif path == 'transfer_owner':
        target = next((u for u in users if u['id'] == data.get('id') and u['active']
                       and u['id'] != user['id']), None)
        if not owner or not target:
            raise Problem('Selecione uma conta ativa para transferir a titularidade.', 403)
        target['role'] = 'owner'
        user['role'] = 'admin'
    elif path == 'account_role':
        target = next((u for u in users if u['id'] == data.get('id') and u['id'] != user['id']), None)
        role = data.get('role')
        if not owner or not target or target['role'] == 'owner' or role not in TEAM_ROLES | {'admin'}:
            raise Problem('Somente o Owner pode alterar este perfil.', 403)
        target['role'] = role
    elif path in ('edit_account_login', 'reset_account_password'):
        target = next((u for u in users if u['id'] == data.get('id') and u['id'] != user['id']), None)
        if not admin or not target or target['role'] == 'owner' or (not owner and target['role'] not in TEAM_ROLES):
            raise Problem('Você não pode alterar o acesso desta conta.', 403)
        if path == 'edit_account_login':
            login = clean(data.get('login')).casefold()
            if not re.fullmatch(r'[\w.@+-]{2,100}', login):
                raise Problem('Informe um usuário válido.')
            if any(u is not target and u['login'] == login for u in users):
                raise Problem('Este usuário já existe.', 409)
            target['login'] = login
            return {'login': login}, None
        password = data.get('password')
        if not isinstance(password, str) or not 8 <= len(password) <= 128:
            raise Problem('Use uma senha de 8 a 128 caracteres.')
        if secrets.compare_digest(target['hash'], password_hash(password, target['salt'])):
            raise Problem('Use uma senha temporária diferente da senha atual.')
        set_account_password(target, password)
        target['must_change_password'] = True
        end_account_sessions(state, target['id'])
    elif path == 'account':
        if data.get('role') not in TEAM_ROLES | ({'admin'} if owner else set()):
            raise Problem('Você não pode conceder esse perfil.', 403)
        person = people.get(data.get('person_id'))
        if data.get('person_id') and (not person or person['account_id']):
            raise Problem('Esta pendência já foi resolvida ou não existe.', 409)
        new = account(person['name'] if person else data['name'], data['login'], data['password'], data['role'])
        if any(u['login'] == new['login'] for u in users):
            raise Problem('Este usuário já existe.')
        if any(normalize(u['name']) == normalize(new['name']) for u in users):
            raise Problem('Já existe uma conta com este nome.')
        new['must_change_password'] = True
        users.append(new)
        if person:
            resolve_person(person, new, rows)
            state['import_people'] = people
            state['revision'] = state.get('revision', 0) + 1
    elif path in ('skills', 'person_details'):
        target = next((u for u in users if u['id'] == data.get('id')), None)
        can_edit = target and (owner or target['id'] == user['id']
            or (admin and target['role'] in TEAM_ROLES)
            or (supervisor and target['role'] == 'volunteer'))
        if path == 'skills' and scoped:
            can_edit = target and target['active'] and sc005_can_edit_skills(state, active_profile, user['id'], target['id'])
        if not can_edit:
            raise Problem('Você não pode editar esta conta.', 403)
        if path == 'person_details':
            email = clean(data.get('email'))
            if len(email) > 254 or (email and not re.fullmatch(r'[^\s@]+@[^\s@]+', email)):
                raise Problem('Informe um e-mail válido.')
            target['email'] = email
            return {}, None
        skills = data.get('skills')
        if scoped:
            scope = state['sc005_scope']
            department = active_profile['department_id']
            catalogue = scope.get('skill_catalogues', {}).get(department)
            if catalogue is None:
                raise Problem('O catálogo deste departamento ainda não está disponível.', 409)
            available = {normalize(skill): skill for skill in catalogue}
            if not isinstance(skills, list) or any(not isinstance(skill, str) or normalize(skill) not in available for skill in skills):
                raise Problem('Selecione habilidades do catálogo deste departamento.')
            chosen = list(dict.fromkeys(available[normalize(skill)] for skill in skills))
            scope['skills'] = [item for item in scope['skills'] if not (
                item['account_id'] == target['id'] and item['department_id'] == department
            )] + [dict(account_id=target['id'], department_id=department, skill=skill) for skill in chosen]
            return {}, None
        available = {normalize(role): role for role in (*ROLES, *(r['role'] for r in rows))}
        available.update({normalize(role): role for u in users for role in u.get('skills', [])})
        if not target or not isinstance(skills, list) or any(normalize(skill) not in available for skill in skills):
            raise Problem('Selecione uma conta e habilidades válidas.')
        target['skills'] = list(dict.fromkeys(available[normalize(skill)] for skill in skills))
    elif path == 'toggle':
        target = next((u for u in users if u['id'] == data.get('id') and u['id'] != user['id']), None)
        if not target or target['role'] == 'owner' or (not owner and target['role'] not in TEAM_ROLES):
            raise Problem('Você não pode alterar o acesso desta conta.', 403)
        target['active'] = not target['active']
        for key in list(sessions):
            if sessions[key]['user'] == target['id']:
                del sessions[key]
                state['drafts'].pop(key, None)
    elif path == 'preview':
        state['drafts'].pop(token, None)
        try:
            source = (excel_rows(data['filename'], base64.b64decode(data['file'], validate=True),
                                 data.get('sheet')) if data.get('file') else text_rows(data['text']))
        except Exception as error:
            if isinstance(error, Problem):
                raise
            if isinstance(error, ImportError):
                raise Problem('Instale as dependências para importar arquivos Excel.') from error
            raise Problem('Não foi possível ler o arquivo ou texto. Confira o formato.') from error
        if isinstance(source, dict):
            return source, None
        draft = validate(source, users)
        for row in draft:
            person = people.get(import_person_id(row['name']))
            if person:
                row['owner'] = person['account_id']
        draft_id = secrets.token_hex(12)
        plan = import_plan(draft, rows, requests, today)
        state['drafts'][token] = dict(id=draft_id, rows=draft, plan=plan, today=today, revision=state.get('revision', 0))
        covered_months = {row['date'][:7] for row in draft}
        shown_ids = {row['current_id'] for row in plan if row['kind'] == 'same'}
        shown_ids.update(target['id'] for row in plan for target in row.get('targets', []))
        missing = [{key: row[key] for key in ('date', 'event', 'role', 'name')}
                   for row in rows if row['date'] >= today and row['date'][:7] in covered_months
                   and row['id'] not in shown_ids]
        return dict(rows=plan, missing=missing, id=draft_id, pending=import_review(
            [row for row in plan if row['kind'] in ('new', 'conflict')], people, users)), None
    elif path == 'publish':
        draft = state['drafts'].get(token)
        if not draft or data.get('id') != draft['id']:
            raise Problem('Revise uma prévia antes de publicar.')
        if draft.get('today') != today or draft['revision'] != state.get('revision', 0):
            raise Problem('A escala ou a data mudou após a prévia. Gere uma nova prévia antes de publicar.', 409)
        incoming = draft['rows']
        for row in incoming:
            person = people.get(import_person_id(row['name']))
            row['owner'] = person['account_id'] if person else assigned_account(users, row['name'])
        plan = import_plan(incoming, rows, requests, today)
        if plan != draft.get('plan'):
            raise Problem('Os dados mudaram após a prévia. Gere uma nova prévia antes de publicar.', 409)
        decisions = data.get('decisions', {})
        if isinstance(decisions, dict) and any(value != 'keep' for value in decisions.values()) and data.get('confirmed') is not True:
            raise Problem('Confirme as alterações antes de publicar.')
        result = apply_import(state, plan, decisions, user['id'])
        if scoped:
            assignments = state['sc005_scope']['assignments']
            for row in state['rows']:
                assignments.setdefault(row['id'], active_profile['department_id'])
        state['import_people'] = import_people({'import_people': people}, state['rows'])
        del state['drafts'][token]
        return result, None
    elif path == 'cancel_swap_request':
        request = next((item for item in requests
                        if item['id'] == data.get('id') and item['owner'] == user['id']), None)
        if not request or (scoped and (not can_confirm or request['row']['id'] not in visible_row_ids)):
            raise Problem('Você só pode cancelar seus próprios pedidos de troca.', 403)
        if request['status'] == 'cancelled' and request.get('cancelled_by_requester'):
            return {}, None
        if request['status'] != 'open' or request['row']['date'] < today:
            raise Problem('Este pedido de troca já foi encerrado.', 409)
        request.update(status='cancelled', cancelled_by_requester=True, cancelled_at=now)
    elif path == 'request':
        row = next((r for r in rows if r['id'] == data.get('id') and r['owner'] == user['id']), None)
        if not row or (scoped and row['id'] not in visible_row_ids):
            raise Problem('Selecione uma atribuição própria para pedir troca.', 403)
        if row.get('cancelled'):
            raise Problem('Esta atividade foi cancelada.', 409)
        if row['date'] < today:
            raise Problem('A data desta atribuição já passou.', 409)
        if any(r['row']['id'] == row['id'] and r['status'] == 'open' for r in requests):
            raise Problem('Já existe um pedido aberto para esta atribuição.')
        requests.insert(0, dict(id=secrets.token_hex(12), row=dict(row), owner=user['id'],
                                reason=clean(data.get('reason'))[:280], status='open', offers=[]))
    elif path in ('offer', 'approve', 'reject', 'reject_offer'):
        request = next((r for r in requests if r['id'] == data.get('id') and r['status'] == 'open'), None)
        if not request or (scoped and request['row']['id'] not in visible_row_ids):
            raise Problem('Este pedido não está mais aberto.', 409)
        if path in ('offer', 'approve') and request['row']['date'] < today:
            raise Problem('A data desta atribuição já passou.', 409)
        offer = next((o for o in request['offers'] if o['id'] == data.get('offer')), None)
        offered = any(o['id'] == user['id'] for o in request['offers'])
        requester_admin = any(u['id'] == request['owner'] and u['active']
                              and u['role'] in ADMIN_ROLES for u in users)
        other_admin = request['owner'] != user['id'] and not offered
        paired_admin = requester_admin and offer is not None and offer['id'] == user['id']
        if path == 'reject' and not other_admin:
            raise Problem('Outro administrador precisa decidir sobre este pedido.', 403)
        if path == 'reject_offer' and not (other_admin or paired_admin):
            raise Problem('Outro administrador precisa decidir sobre esta oferta.', 403)
        if path == 'approve':
            if scoped:
                allowed = sc005_can_approve_swap(
                    state, active_profile, user['id'], request['row']['id'],
                    request['owner'], offer['id'] if offer else None,
                )
                if not allowed:
                    raise Problem('Seu perfil ativo não pode aprovar esta troca.', 403)
            elif not (owner or other_admin or paired_admin):
                raise Problem('Outro administrador precisa aprovar esta troca.', 403)
        required_skill = normalize(request['row']['role'])

        def qualified_for_offer(account):
            skills = sc005_department_skills(state, account['id'], active_profile['department_id']) if scoped else account.get('skills', [])
            return any(normalize(skill) == required_skill for skill in skills)

        if path == 'offer':
            if not qualified_for_offer(user):
                raise Problem('Sua conta não tem a habilidade exigida para esta função.', 403)
            if request['offers']:
                raise Problem('Este pedido já tem uma oferta aguardando aprovação.', 409)
            if request['owner'] == user['id']:
                raise Problem('Oferta indisponível para esta conta.', 403)
            request['offers'].append(dict(id=user['id'], name=user['name']))
        elif path == 'reject':
            request['status'] = 'rejected'
        elif path == 'reject_offer':
            if not offer:
                raise Problem('Esta oferta já foi decidida ou não existe.', 409)
            request['offers'].remove(offer)
            request.setdefault('rejected_offers', []).append(
                dict(offer, decided_by=user['id'], decided_at=now))
        else:
            row = next((r for r in rows if r['id'] == request['row']['id'] and r['owner'] == request['owner']), None)
            if not row or row.get('cancelled') or not offer or not any(u['id'] == offer['id'] and u['active'] and
                    qualified_for_offer(u) for u in users):
                raise Problem('A atribuição ou a oferta está indisponível.', 409)
            if any(not r.get('cancelled') and r['id'] != row['id'] and r['date'] == row['date'] and
                   normalize(r['event']) == normalize(row['event']) and
                   normalize(r['role']) == normalize(row['role']) and r['owner'] == offer['id']
                   for r in rows):
                raise Problem('Este voluntário já está nesta função no mesmo culto.', 409)
            assign(row, offer['id'], offer['name'])
            state['revision'] = state.get('revision', 0) + 1
            request.update(status='approved', approved=offer['name'], approved_id=offer['id'], approved_by=user['name'],
                           approved_by_id=user['id'], approved_at=now)
    else:
        raise Problem('Página indisponível.', 404)
    return {}, None


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime='application/json', token=None, auth_project=None, tenant_token=None):
        self.send_response(status)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        policy = "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"
        if auth_project and re.fullmatch(r'[a-z0-9]{20}', auth_project):
            policy += f"; connect-src 'self' https://{auth_project}.supabase.co"
        self.send_header('Content-Security-Policy', policy)
        if token is not None:
            secure = '; Secure' if self.server.secure_cookie else ''
            age = 43200 if token else 0
            self.send_header('Set-Cookie', f'{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}{secure}')
        if tenant_token is not None:
            secure = '; Secure' if self.server.secure_cookie else ''
            age = tenant_cookie_age(tenant_token) if tenant_token else 0
            self.send_header('Set-Cookie', f'{TENANT_COOKIE}={tenant_token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}{secure}')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def health(self, check_database):
        ready = True
        if check_database:
            try:
                if self.server.cloud:
                    ready = self.server.cloud.ready()
                else:
                    uri = Path(self.server.db).resolve().as_uri() + '?mode=ro'
                    with closing(sqlite3.connect(uri, uri=True, timeout=2)) as connection:
                        ready = connection.execute('SELECT 1 FROM app WHERE id = 1').fetchone() is not None
            except (sqlite3.Error, *self.server.cloud_errors):
                ready = False
        revision = os.getenv('SOURCE_COMMIT', '')
        if not re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', revision):
            revision = None
        return self.reply(200 if ready else 503, json.dumps({
            'status': 'ok' if ready else 'unavailable', 'revision': revision
        }).encode())

    def tenant_cookie(self):
        cookie = SimpleCookie(self.headers.get('Cookie', ''))
        return cookie[TENANT_COOKIE].value if TENANT_COOKIE in cookie else None

    def do_GET(self):
        if self.path in ('/health/live', '/health/ready'):
            return self.health(check_database=self.path == '/health/ready')
        path = urlsplit(self.path).path
        if path == '/' and self.tenant_cookie():
            self.send_response(303)
            self.send_header('Location', '/igreja')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if path == '/api/onboarding/config':
            project_ref = os.environ.get('SCALIFY_ONBOARDING_PROJECT_REF', '')
            key = os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', '')
            if not self.server.cloud or not re.fullmatch(r'[a-z0-9]{20}', project_ref) or not key.startswith('sb_publishable_'):
                return self.reply(404, b'{}')
            return self.reply(200, json.dumps({
                'auth_url': f'https://{project_ref}.supabase.co/auth/v1',
                'publishable_key': key,
            }).encode())
        if path in ASSETS:
            filename, mime = ASSETS[path]
            body = (ROOT / filename).read_bytes()
            if path == '/':
                revision = os.getenv('SOURCE_COMMIT', '')
                if re.fullmatch(r'[0-9a-f]{40}(?:[0-9a-f]{24})?', revision):
                    body = body.replace(b'src="app.js"', f'src="app.js?v={revision}"'.encode())
                    body = body.replace(b'href="style.css"', f'href="style.css?v={revision}"'.encode())
                    body = body.replace(b'/scalify-icone-01.svg"', f'/scalify-icone-01.svg?v={revision}"'.encode())
            auth_project = os.environ.get('SCALIFY_ONBOARDING_PROJECT_REF') if path in ('/comecar', '/igreja') else None
            self.reply(200, body, mime, auth_project=auth_project)
        elif match := re.fullmatch(r'/api/avatar/([a-f0-9]+)', path):
            self.api('avatar', {'id': match[1]})
        elif self.path in ('/api/state', '/api/notifications', '/api/profile_options'):
            self.api(self.path[5:], {})
        else:
            self.reply(404, b'{}')

    def do_POST(self):
        if not self.path.startswith('/api/') or self.path in ('/api/state', '/api/avatar', '/api/notifications'):
            return self.reply(404, b'{}')
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415, b'{}')
        try:
            length = int(self.headers.get('Content-Length', 0))
            if not 0 < length <= 8_000_000:
                raise ValueError
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, '{"error":"Confira o tamanho e o formato dos dados."}'.encode())
        self.api(self.path[5:], data)

    def onboarding_api(self, path, data):
        project_ref = os.environ.get('SCALIFY_ONBOARDING_PROJECT_REF', '')
        if path == 'onboarding/logout':
            return self.reply(200, b'{}', tenant_token='')
        if not self.server.cloud or not project_ref:
            return self.reply(404, b'{}')
        try:
            if path == 'onboarding/check-invite':
                email = data.get('email')
                if email is not None and (not isinstance(email, str) or len(email) > 254):
                    raise OnboardingError('Convite indisponível.')
                with self.server.cloud.connect() as db:
                    check_volunteer_invite(db, data.get('code'), email)
                return self.reply(200, b'{}')
            if path == 'onboarding/password-login':
                identifier, password = data.get('identifier'), data.get('password')
                if (not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 254
                        or not isinstance(password, str) or not 1 <= len(password) <= 128):
                    raise OnboardingAuthError('Usuário ou senha inválidos.', 401)
                with self.server.cloud.connect() as db:
                    email = login_email(db, identifier)
                if not email:
                    raise OnboardingAuthError('Usuário ou senha inválidos.', 401)
                token = password_login(project_ref, os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', ''), email, password)
                return self.reply(200, json.dumps({'access_token': token}).encode())
            if path in ('onboarding/request-login', 'onboarding/verify-login'):
                identifier, token = data.get('identifier'), data.get('token')
                verifying = path == 'onboarding/verify-login'
                if (not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 254
                        or (verifying and (not isinstance(token, str) or not re.fullmatch(r'[0-9]{6}', token)))):
                    raise OnboardingError('Confira os campos enviados.')
                with self.server.cloud.connect() as db:
                    email = login_email(db, identifier)
                if not email:
                    if verifying:
                        raise OnboardingAuthError('Código de acesso inválido ou expirado.', 401)
                    return self.reply(200, b'{}')
                try:
                    access_token = email_login(
                        project_ref, os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', ''),
                        email, token if verifying else None,
                    )
                except OnboardingAuthError:
                    if verifying:
                        raise
                    # Do not disclose whether the submitted alias exists, even if
                    # the provider rejects a delivery or imposes a rate limit.
                    return self.reply(200, b'{}')
                body = {'access_token': access_token} if verifying else {}
                return self.reply(200, json.dumps(body).encode())
            bearer = self.headers.get('Authorization')
            if not bearer and self.tenant_cookie():
                bearer = 'Bearer ' + self.tenant_cookie()
            identity = verify_onboarding_login(
                bearer, project_ref,
                os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', ''),
            )
            if path == 'onboarding/session-cookie':
                if not bearer or not tenant_cookie_age(bearer[7:]):
                    raise OnboardingAuthError('Entre novamente para continuar.', 401)
                return self.reply(200, b'{}', token='', tenant_token=bearer[7:])
            if path == 'onboarding/set-password':
                update_password(project_ref, os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', ''),
                                bearer, data.get('password'))
                return self.reply(200, b'{}')
            fields = {
                'onboarding/create-church': ('name', 'city', 'state_code'),
                'onboarding/accept-invite': ('code',),
                'onboarding/create-department': ('church_id', 'name'),
                'onboarding/issue-invite': ('church_id', 'department_id', 'recipient_email'),
                'onboarding/register-profile': ('first_name', 'last_name', 'whatsapp', 'login_name'),
            }.get(path, ())
            if any(not isinstance(data.get(field), str) or len(data[field]) > 160
                   for field in fields):
                raise OnboardingError('Confira os campos enviados.')
            with self.server.cloud.connect() as db:
                account_id = bind_verified_identity(
                    db, issuer=identity.issuer, subject=identity.subject,
                    email=identity.email, verified_at=identity.verified_at,
                )
                if path in ('onboarding/create-church', 'onboarding/accept-invite'):
                    profile = db.execute(
                        'SELECT 1 FROM scalify_onboarding.account_profiles WHERE account_id = %s',
                        (account_id,),
                    ).fetchone()
                    if profile is None:
                        raise OnboardingError('Preencha seu cadastro para continuar.')
                if path == 'onboarding/register-profile':
                    register_account_profile(db, account_id, *(data[field] for field in fields))
                    body = {}
                elif path == 'onboarding/create-church':
                    city, uf = canonical_municipality(data['city'], data['state_code'])
                    church_id = create_church(db, account_id, data['name'], city, uf)
                    body = {'church_id': str(church_id)}
                elif path == 'onboarding/schedule':
                    body = published_schedule(
                        db, account_id, data.get('church_id'), data.get('department_id'), data.get('role'),
                    )
                elif path == 'onboarding/create-department':
                    church_id = UUID(data['church_id'])
                    department_id = create_department(db, account_id, church_id, data['name'])
                    body = {'department_id': str(department_id)}
                elif path == 'onboarding/issue-invite':
                    church_id, department_id = UUID(data['church_id']), UUID(data['department_id'])
                    _, code = issue_volunteer_invite(db, account_id, church_id, department_id, data['recipient_email'])
                    body = {'code': code}
                elif path == 'onboarding/accept-invite':
                    church_id, department_id = accept_volunteer_invite(db, account_id, data['code'])
                    body = {'church_id': str(church_id), 'department_id': str(department_id)}
                else:
                    departments = db.execute(
                        """
                        SELECT d.church_id, d.id, d.name, c.name
                        FROM scalify_onboarding.departments d
                        JOIN scalify_onboarding.churches c ON c.id = d.church_id
                        WHERE EXISTS (
                            SELECT 1 FROM scalify_onboarding.church_admins a
                            WHERE a.church_id = d.church_id AND a.account_id = %s
                        ) OR EXISTS (
                            SELECT 1 FROM scalify_onboarding.department_roles r
                            WHERE r.church_id = d.church_id AND r.department_id = d.id
                              AND r.account_id = %s AND r.role = 'leader'
                        )
                        ORDER BY c.name, d.name, d.id
                        """,
                        (account_id, account_id),
                    ).fetchall()
                    body = {'has_profile': db.execute('SELECT 1 FROM scalify_onboarding.account_profiles WHERE account_id = %s', (account_id,)).fetchone() is not None, 'departments': [
                        {'church_id': str(church), 'id': str(department), 'name': name,
                         'church_name': church_name}
                        for church, department, name, church_name in departments
                    ], 'profiles': [
                        {'church_id': str(profile.church_id), 'church_name': profile.church_name,
                         'department_id': str(profile.department_id) if profile.department_id else None,
                         'department_name': profile.department_name, 'role': profile.role}
                        for profile in church_profiles(db, account_id)
                    ]}
            if path == 'onboarding/issue-invite':
                body['delivery'] = send_invite_email(data['recipient_email'], body['code'])
            return self.reply(200, json.dumps(body).encode())
        except OnboardingAuthError as error:
            body = {'error': str(error)}
            if error.retry_after is not None:
                body['retry_after'] = error.retry_after
            return self.reply(error.status, json.dumps(body).encode(), tenant_token='' if error.status == 401 and not self.headers.get('Authorization') and self.tenant_cookie() else None)
        except ValueError as error:
            return self.reply(400, json.dumps({'error': str(error) if isinstance(error, OnboardingError)
                                                else 'Confira os campos enviados.'}).encode())
        except self.server.cloud_errors:
            return self.reply(503, '{"error":"Cadastro temporariamente indisponível."}'.encode())

    def unified_login(self, data):
        identifier, password = data.get('login'), data.get('password')
        if not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 254 or not isinstance(password, str) or not 1 <= len(password) <= 128:
            return self.reply(401, '{"error":"Usuário ou senha inválidos."}'.encode())
        mode = data.get('mode', 'auto')
        if mode not in ('auto', 'legacy'):
            return self.reply(401, '{"error":"Usuário ou senha inválidos."}'.encode())
        if mode == 'legacy':
            # Intentional legacy sign-in is independent and still validates the legacy password.
            return self.legacy_api('login', data, clear_tenant=True)
        project_ref = os.environ.get('SCALIFY_ONBOARDING_PROJECT_REF', '')
        publishable_key = os.environ.get('SCALIFY_ONBOARDING_PUBLISHABLE_KEY', '')
        if self.server.cloud and project_ref:
            try:
                with self.server.cloud.connect() as db:
                    email = login_email(db, identifier)
                if email:
                    token = password_login(project_ref, publishable_key, email, password)
                    verify_onboarding_login('Bearer ' + token, project_ref, publishable_key)
                    if not tenant_cookie_age(token):
                        raise OnboardingAuthError('Usuário ou senha inválidos.', 401)
                    return self.reply(200, b'{"redirect":"/igreja"}', token='', tenant_token=token)
            except OnboardingAuthError:
                return self.reply(401, '{"error":"Usuário ou senha inválidos."}'.encode())
            except self.server.cloud_errors:
                return self.reply(503, '{"error":"Banco de dados indisponível. Tente novamente."}'.encode())
        # An alias resolved in the tenant registry never falls back to legacy.
        return self.legacy_api('login', data, clear_tenant=True)

    def api(self, path, data):
        if path == 'unified-login':
            return self.unified_login(data)
        if path in ('onboarding/session', 'onboarding/create-church', 'onboarding/accept-invite',
                    'onboarding/register-profile', 'onboarding/request-login', 'onboarding/verify-login', 'onboarding/check-invite',
                    'onboarding/password-login', 'onboarding/set-password', 'onboarding/session-cookie', 'onboarding/logout',
                    'onboarding/create-department', 'onboarding/issue-invite', 'onboarding/schedule'):
            return self.onboarding_api(path, data)
        if self.tenant_cookie():
            return self.reply(403, '{"error":"Use o painel da sua igreja."}'.encode())
        return self.legacy_api(path, data)

    def legacy_api(self, path, data, clear_tenant=False):
        cookie = SimpleCookie(self.headers.get('Cookie', ''))
        token = cookie[COOKIE].value if COOKIE in cookie else None
        writable = path not in ('state', 'avatar', 'notifications', 'profile_options')
        try:
            if self.server.cloud:
                body, token = self.server.cloud.run(lambda state: notifications.after_action(path, data, state, token, action), writable)
            else:
                with closing(sqlite3.connect(self.server.db)) as connection, connection:
                    if writable:
                        connection.execute('BEGIN IMMEDIATE')
                    state = json.loads(connection.execute('SELECT state FROM app WHERE id=1').fetchone()[0])
                    body, token = notifications.after_action(path, data, state, token, action)
                    if writable:
                        connection.execute('UPDATE app SET state=? WHERE id=1', (json.dumps(state),))
            if path == 'avatar':
                content = avatar_store.storage_request('GET', 'authenticated/' + avatar_store.object_path(body))
                return self.reply(200, content, 'image/jpeg')
            if path == 'set_avatar':
                previous = body.pop('previous')
                if previous:
                    try:
                        avatar_store.storage_request('DELETE', avatar_store.object_path(previous))
                    except avatar_store.AvatarStorageError:
                        self.log_error('Não foi possível remover um avatar substituído.')
            self.reply(200, json.dumps(body).encode(), token=token, tenant_token='' if clear_tenant else None)
        except avatar_store.AvatarStorageError as error:
            self.reply(503, json.dumps({'error': str(error)}).encode())
        except Problem as error:
            self.reply(error.status, json.dumps({'error': str(error)}).encode())
        except (KeyError, TypeError, ValueError):
            self.reply(400, '{"error":"Confira os campos enviados."}'.encode())
        except self.server.cloud_errors:
            self.reply(503, '{"error":"Banco de dados indisponível. Tente novamente."}'.encode())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--db', type=Path)
    parser.add_argument('--demo', action='store_true')
    parser.add_argument('--secure-cookie', action='store_true', help='Ative atrás de um proxy HTTPS.')
    parser.add_argument('--supabase', action='store_true')
    parser.add_argument('--import-sqlite', type=Path, metavar='ARQUIVO')
    parser.add_argument('--require-initialized', action='store_true')
    args = parser.parse_args()
    cloud = None
    cloud_errors = ()
    if args.require_initialized and (not args.supabase or args.import_sqlite):
        parser.error('--require-initialized exige --supabase e não pode ser usado com --import-sqlite.')
    if args.import_sqlite and not args.supabase:
        parser.error('--import-sqlite exige --supabase.')
    if args.supabase:
        if args.demo or args.db:
            parser.error('--supabase não usa --demo ou --db.')
        from cloud_store import CloudStore, psycopg
        from getpass import getpass
        cloud_errors = (psycopg.Error,)
        dsn = os.environ.get('VERBO_JANGA_DATABASE_URL') or getpass('Conexão PostgreSQL do Supabase: ')
        try:
            cloud = CloudStore(dsn)
            cloud.start(args.import_sqlite, new_state, args.require_initialized)
        except cloud_errors as error:
            message = str(error).lower()
            reason = 'erro PostgreSQL sem classificação'
            for fragments, description in (
                (('invalid percent', 'invalid uri', 'invalid connection option', 'missing "="'), 'URI PostgreSQL inválida'),
                (('password authentication failed', 'invalid password'), 'senha recusada'),
                (('tenant or user not found', 'role does not exist'), 'usuário ou projeto incorreto no pooler'),
                (('certificate', 'ssl error', 'sslrootcert'), 'falha no certificado ou TLS'),
                (('could not translate host', 'name or service not known'), 'host sem resolução DNS'),
                (('timeout', 'network is unreachable', 'connection refused'), 'conexão de rede indisponível'),
            ):
                if any(fragment in message for fragment in fragments):
                    reason = description
                    break
            if isinstance(error, psycopg.errors.UndefinedTable):
                reason = 'tabelas do Scalify ausentes'
            if reason == 'host sem resolução DNS':
                import socket
                from psycopg.conninfo import conninfo_to_dict

                expected_host = 'aws-2-us-east-1.pooler.supabase.com'
                configured_host = conninfo_to_dict(dsn).get('host', '').lower()
                if configured_host != expected_host:
                    reason = 'host na URI difere do Session pooler informado'
                else:
                    try:
                        socket.getaddrinfo(expected_host, 5432, type=socket.SOCK_STREAM)
                    except OSError:
                        reason = 'container não resolve o host correto do Session pooler'
                    else:
                        reason = 'host correto resolve agora, mas falhou ao conectar'
            code = error.sqlstate or 'indisponível'
            raise SystemExit(f'Falha na conexão do Scalify: {reason} (SQLSTATE {code}).') from None
        except (ValueError, sqlite3.Error) as error:
            raise SystemExit(str(error)) from None
    db = args.db or ROOT / ('demo.sqlite' if args.demo else 'escala.sqlite')
    if cloud is None:
        initialize(db, args.demo)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.db, server.secure_cookie = db, args.secure_cookie
    server.cloud, server.cloud_errors = cloud, cloud_errors
    print(f'Aplicativo disponível na porta {args.port}.', flush=True)
    if cloud is not None:
        notifications.start(cloud)
    server.serve_forever()


if __name__ == '__main__':
    main()

