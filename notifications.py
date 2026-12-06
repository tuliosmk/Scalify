"""Central de notificações e entrega Web Push do Scalify."""
import base64
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

TZ = ZoneInfo('America/Sao_Paulo')
# Horários regulares. Eventos especiais precisam de horário explícito.
REGULAR = {'Quinta Noite': '20:00', 'Domingo Manhã': '10:00',
           'Domingo Tarde': '17:00', 'Domingo Noite': '19:30'}
PUSH_HOSTS = {'fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'}
EVENT_ACTIONS = {'publish', 'approve', 'edit_assignment', 'review_direct_change', 'restore_assignment', 'cancel_assignment', 'cancel_event'}


def endpoint(value):
    if not isinstance(value, str) or len(value) > 2000 or re.search(r'[\s\\]', value):
        raise ValueError('Inscrição inválida.')
    url = urlsplit(value)
    if (url.scheme != 'https' or url.netloc != url.hostname or
            url.hostname not in PUSH_HOSTS and not re.fullmatch(r'[a-z0-9-]+\.notify\.windows\.com', url.hostname or '') or
            not url.path or url.fragment):
        raise ValueError('Provedor de push indisponível.')
    return value


def inbox(state, account):
    return state.get('notifications', {}).get(account, [])


def emit(state, account, key, title, body, row, now, swap_request=None):
    if not account or not any(u['id'] == account and u['active'] for u in state['users']):
        return
    items = state.setdefault('notifications', {}).setdefault(account, [])
    if any(item['id'] == key for item in items):
        return
    item = dict(id=key, title=title, body=body, row=row['id'], at=now, read=False)
    item['schedule'] = {field: row[field] for field in ('date', 'event', 'role')}
    if swap_request is not None:
        item['swap_request'] = swap_request
    marker = row.get('assignment_version') or row['id']
    items.insert(0, item)
    del items[100:]
    for device, sub in state.get('push_devices', {}).items():
        if sub['account'] == account:
            state.setdefault('push_queue', {})[device + ':' + key] = dict(
                device=device, item=item.copy(), version=marker, attempt=0, due=now)


def after_action(path, data, state, token, action):
    if path not in EVENT_ACTIONS:
        return action(path, data, state, token)
    review = next((item for item in state.get('direct_reviews', []) if item['id'] == data.get('id')), None) if path == 'review_direct_change' else None
    replacement = (path == 'edit_assignment' and not data.get('swap_id')
                   or review is not None and not review['command'].get('swap_id'))
    before = {r['id']: (r.get('owner'), r.get('assignment_version'), bool(r.get('cancelled')))
              for r in state['rows']}
    result = action(path, data, state, token)
    now = time.time()
    swap_request = data['id'] if path == 'approve' else None
    for row in state['rows']:
        old = before.get(row['id'])
        current = (row.get('owner'), row.get('assignment_version'), bool(row.get('cancelled')))
        if old == current:
            continue
        version = current[1] or row['id']
        key = row['id'] + ':' + version
        if path in ('cancel_assignment', 'cancel_event'):
            emit(state, current[0], 'cancel:' + key, 'Atividade cancelada',
                 'Sua atribuição foi cancelada. Confira a escala atualizada.', row, now)
            continue
        if current[2]:
            continue
        if old and old[0] != current[0] and (path == 'publish' or replacement):
            emit(state, old[0], 'removed:' + key, 'Atribuição alterada',
                 'Você foi removido desta atividade. Confira a escala atualizada.', row, now)
        if path == 'publish':
            emit(state, current[0], 'publication:' + key, 'Escala publicada',
                 'Você tem uma nova atribuição. Abra a escala para confirmar.', row, now)
        elif path == 'restore_assignment' or replacement:
            emit(state, current[0], 'confirm:' + key, 'Confirmação solicitada',
                 'Confira e confirme sua atribuição na escala.', row, now)
        else:
            emit(state, current[0], 'swap:' + key, 'Troca aprovada',
                 'Você assumiu esta atribuição.', row, now, swap_request)
            if old and old[0] != current[0]:
                emit(state, old[0], 'swap:' + key, 'Troca aprovada',
                     'Você deixou esta atribuição.', row, now, swap_request)
    return result


def service_time(row):
    try:
        configured = json.loads(os.getenv('SCALIFY_EVENT_TIMES', '{}'))
        clock = configured.get(row['date'] + '|' + row['event'], configured.get(row['event'], REGULAR.get(row['event'])))
        if not isinstance(clock, str) or not re.fullmatch(r'[0-9]{2}:[0-9]{2}', clock):
            return None
        return datetime.fromisoformat(row['date'] + 'T' + clock).replace(tzinfo=TZ)
    except (ValueError, AttributeError):
        return None


def reminders(state, now):
    sent = state.setdefault('notification_reminders', {})
    for key, expires in list(sent.items()):
        if expires < now.timestamp():
            del sent[key]
    for row in state['rows']:
        owner = row.get('owner')
        if row.get('cancelled') or not owner or not now.date() <= datetime.fromisoformat(row['date']).date() <= (now + timedelta(days=1)).date():
            continue
        start = service_time(row)
        if not start or not start - timedelta(hours=24) <= now < start - timedelta(hours=23, minutes=45):
            continue
        key = 'reminder:' + row['id'] + ':' + (row.get('assignment_version') or row['id']) + ':' + owner
        if key not in sent:
            emit(state, owner, key, 'Lembrete de escala', 'Você tem uma atribuição em breve.', row, now.timestamp())
            sent[key] = start.timestamp()


def keypair(state):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    keys = state.get('push_keys')
    if not keys:
        private = ec.generate_private_key(ec.SECP256R1())
        private_raw = private.private_numbers().private_value.to_bytes(32, 'big')
        public_raw = private.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        keys = {name: base64.urlsafe_b64encode(raw).decode().rstrip('=') for name, raw in
                [('private', private_raw), ('public', public_raw)]}
        state['push_keys'] = keys
    return keys


def subscribe(state, account, data):
    address = endpoint(data.get('endpoint'))
    keys = data.get('keys')
    if not isinstance(keys, dict) or not all(isinstance(keys.get(k), str) and re.fullmatch(r'[\w-]{20,100}', keys[k], re.ASCII)
                                             for k in ('p256dh', 'auth')):
        raise ValueError('Inscrição inválida.')
    devices = state.setdefault('push_devices', {})
    for device, existing in list(devices.items()):
        if existing['subscription']['endpoint'] == address:
            # Prova de posse das chaves da inscrição ao reivindicar um dispositivo.
            if existing['subscription']['keys'] != {k: keys[k] for k in ('auth', 'p256dh')}:
                raise ValueError('Inscrição inválida.')
            del devices[device]
    device = secrets.token_urlsafe(18)
    devices[device] = dict(account=account, subscription=dict(endpoint=address, keys={k: keys[k] for k in ('auth', 'p256dh')}))
    now = time.time()
    test = dict(id='test:' + device, at=now)
    state.setdefault('push_queue', {})[test['id']] = dict(
        device=device, item=test, version=None, attempt=0, due=now)
    return device


def unsubscribe(state, account, device):
    devices = state.get('push_devices', {})
    if isinstance(device, str) and devices.get(device, {}).get('account') == account:
        del devices[device]


def claim(state):
    now = datetime.now(TZ)
    reminders(state, now)
    devices = state.get('push_devices', {})
    queue = state.get('push_queue', {})
    active = {u['id'] for u in state['users'] if u['active']}
    rows = {row['id']: row for row in state['rows']}
    for key, job in list(queue.items()):
        item = job['item']
        if not item['id'].startswith('test:'):
            row = rows.get(item['row'])
            if (not row or bool(row.get('cancelled')) != item['id'].startswith('cancel:')
                    or (row.get('assignment_version') or row['id']) != job['version']):
                del queue[key]
                continue
        target = devices.get(job['device'])
        if not target or target['account'] not in active or job['item']['at'] < now.timestamp() - 3600:
            del queue[key]
            continue
        if job['due'] <= now.timestamp():
            job['attempt'] += 1
            job['due'] = now.timestamp() + 120
            return key, job.copy(), target['subscription'], state['push_keys']['private']
    return None


def send(subscription, private, item):
    import requests
    from pywebpush import WebPushException, webpush
    from hashlib import sha256
    endpoint(subscription['endpoint'])
    # Lock screen payload omits names, dates, roles and attendance.
    with requests.Session() as session:
        session.max_redirects = 0
        try:
            webpush(subscription_info=subscription, vapid_private_key=private,
                    vapid_claims={'sub': 'mailto:scalify@verbojanga.com'},
                    data=json.dumps({'tag': sha256(item['id'].encode()).hexdigest()[:32]}),
                    headers={'Topic': sha256(item['id'].encode()).hexdigest()[:32]},
                    ttl=120, timeout=6, requests_session=session)
            kind = 'teste de ativação' if item['id'].startswith('test:') else 'aviso de escala'
            print('Web Push aceito pelo provedor: ' + kind, flush=True)
            return 'done'
        except WebPushException as error:
            status = error.response.status_code if error.response is not None else None
            print(f'Web Push recusado pelo provedor (HTTP {status or "indisponível"}).', flush=True)
            return 'expired' if status in (404, 410) else 'retry'
        except requests.RequestException as error:
            print('Falha de transporte Web Push: ' + type(error).__name__, flush=True)
            return 'retry'


def finish(state, key, job, outcome):
    queue = state.get('push_queue', {})
    if queue.get(key, {}).get('attempt') != job['attempt']:
        return
    if outcome != 'retry' or job['attempt'] >= 4:
        queue.pop(key, None)
    if outcome == 'expired':
        state.get('push_devices', {}).pop(job['device'], None)


def start(cloud):
    def work():
        while True:
            try:
                for _ in range(12):
                    task = cloud.run(claim, True)
                    if task is None:
                        break
                    key, job, subscription, private = task
                    outcome = send(subscription, private, job['item'])
                    cloud.run(lambda state: finish(state, key, job, outcome), True)
            except Exception as error:
                print('Falha no ciclo de notificações: ' + type(error).__name__, flush=True)
            time.sleep(30)
    threading.Thread(target=work, daemon=True, name='scalify-push').start()
