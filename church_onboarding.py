"""Transactional operations for church onboarding.

The caller must pass the account ID resolved from the authenticated session.
Account creation and email verification belong to the identity service.
"""

from datetime import timedelta
from hashlib import sha256
import re
from secrets import token_urlsafe


class OnboardingError(ValueError):
    """An onboarding request could not be completed."""


def create_church(db, account_id, name, city, state_code):
    """Create a church and give its verified creator the Admin role."""
    name, city, state_code = name.strip(), city.strip(), state_code.strip().upper()
    if not name or not city or re.fullmatch(r"[A-Z]{2}", state_code) is None:
        raise OnboardingError("Informe nome, cidade e UF.")
    with db.transaction():
        row = db.execute(
            """
            INSERT INTO scalify_onboarding.churches (name, city, state_code, owner_account_id)
            SELECT %s, %s, %s, id FROM scalify_onboarding.accounts WHERE id = %s
            RETURNING id
            """,
            (name, city, state_code, account_id),
        ).fetchone()
        if row is None:
            raise OnboardingError("Verifique seu e-mail para criar uma igreja.")
        church_id = row[0]
        db.execute(
            "INSERT INTO scalify_onboarding.memberships (church_id, account_id) VALUES (%s, %s)",
            (church_id, account_id),
        )
        db.execute(
            "INSERT INTO scalify_onboarding.church_admins (church_id, account_id) VALUES (%s, %s)",
            (church_id, account_id),
        )
    return church_id


def issue_volunteer_invite(db, account_id, church_id, department_id, recipient_email):
    """Return a one-time volunteer token for a department the issuer may manage."""
    recipient_email = recipient_email.strip().lower()
    if re.fullmatch(r"[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+", recipient_email) is None:
        raise OnboardingError("Informe um e-mail válido do convidado.")
    token = token_urlsafe(32)
    digest = sha256(token.encode("ascii")).digest()
    with db.transaction():
        row = db.execute(
            """
            INSERT INTO scalify_onboarding.volunteer_invites
                (church_id, department_id, issued_by, recipient_email, token_digest, expires_at)
            SELECT d.church_id, d.id, %s, %s, %s, statement_timestamp() + %s
            FROM scalify_onboarding.departments d
            WHERE d.church_id = %s AND d.id = %s
              AND (
                EXISTS (SELECT 1 FROM scalify_onboarding.church_admins a
                        WHERE a.church_id = d.church_id AND a.account_id = %s)
                OR EXISTS (SELECT 1 FROM scalify_onboarding.department_roles r
                           WHERE r.church_id = d.church_id AND r.department_id = d.id
                             AND r.account_id = %s AND r.role = 'leader')
              )
            RETURNING id
            """,
            (account_id, recipient_email, digest, timedelta(days=2), church_id, department_id,
             account_id, account_id),
        ).fetchone()
        if row is None:
            raise OnboardingError("Convite indisponível para este departamento.")
    return row[0], token


def check_volunteer_invite(db, token, email=None):
    """Preflight a high-entropy invite without returning recipient information."""
    if not isinstance(token, str) or re.fullmatch(r"[A-Za-z0-9_-]{43}", token) is None:
        raise OnboardingError("Convite indisponível.")
    digest = sha256(token.encode("ascii")).digest()
    if email is not None and not isinstance(email, str):
        raise OnboardingError("Convite indisponível.")
    email = email.strip().lower() if email is not None else None
    row = db.execute(
        """
        SELECT 1 FROM scalify_onboarding.volunteer_invites
        WHERE token_digest = %s AND revoked_at IS NULL AND accepted_at IS NULL
          AND expires_at > statement_timestamp()
          AND (%s::text IS NULL OR recipient_email = %s)
        """, (digest, email, email),
    ).fetchone()
    if row is None:
        raise OnboardingError("Convite indisponível ou e-mail incompatível.")


def accept_volunteer_invite(db, account_id, token):
    """Grant the invited role to the matching verified account exactly once."""
    if re.fullmatch(r"[A-Za-z0-9_-]{43}", token) is None:
        raise OnboardingError("Convite indisponível.")
    digest = sha256(token.encode("ascii")).digest()
    with db.transaction():
        row = db.execute(
            """
            SELECT i.id, i.church_id, i.department_id
            FROM scalify_onboarding.volunteer_invites i
            JOIN scalify_onboarding.accounts a ON a.verified_email = i.recipient_email
            WHERE i.token_digest = %s AND a.id = %s
              AND i.revoked_at IS NULL AND i.accepted_at IS NULL
            FOR UPDATE OF i
            """,
            (digest, account_id),
        ).fetchone()
        if row is None:
            raise OnboardingError("Convite indisponível.")
        invite_id, church_id, department_id = row
        db.execute(
            """
            INSERT INTO scalify_onboarding.memberships (church_id, account_id)
            VALUES (%s, %s) ON CONFLICT DO NOTHING
            """,
            (church_id, account_id),
        )
        db.execute(
            """
            INSERT INTO scalify_onboarding.department_roles
                (church_id, department_id, account_id, role)
            VALUES (%s, %s, %s, 'volunteer') ON CONFLICT DO NOTHING
            """,
            (church_id, department_id, account_id),
        )
        accepted = db.execute(
            """
            UPDATE scalify_onboarding.volunteer_invites
            SET accepted_at = statement_timestamp(), accepted_by = %s
            WHERE id = %s AND expires_at > statement_timestamp()
            RETURNING id
            """,
            (account_id, invite_id),
        ).fetchone()
        if accepted is None:
            raise OnboardingError("Convite indisponível.")
    return church_id, department_id


def revoke_volunteer_invite(db, account_id, church_id, invite_id):
    """Revoke an unused invite when the actor administers its church."""
    with db.transaction():
        revoked = db.execute(
            """
            UPDATE scalify_onboarding.volunteer_invites i
            SET revoked_at = statement_timestamp()
            FROM scalify_onboarding.church_admins a
            WHERE a.church_id = i.church_id AND a.account_id = %s
              AND i.church_id = %s AND i.id = %s
              AND i.revoked_at IS NULL AND i.accepted_at IS NULL
            RETURNING i.id
            """,
            (account_id, church_id, invite_id),
        ).fetchone()
        if revoked is None:
            raise OnboardingError("Convite indisponível.")


def create_department(db, account_id, church_id, name):
    """Create a department in a church administered by the authenticated account."""
    name = name.strip()
    if not name:
        raise OnboardingError("Informe o nome do departamento.")
    with db.transaction():
        row = db.execute(
            """
            INSERT INTO scalify_onboarding.departments (church_id, name)
            SELECT church_id, %s FROM scalify_onboarding.church_admins
            WHERE church_id = %s AND account_id = %s
            RETURNING id
            """,
            (name, church_id, account_id),
        ).fetchone()
        if row is None:
            raise OnboardingError("Departamento indisponível.")
        return row[0]
