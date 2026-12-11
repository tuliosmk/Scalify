"""Bind provider-verified identity to an onboarding account.

Call bind_verified_identity only with claims verified by the server against the
configured identity provider. Legacy accounts are never linked by email.
"""

from datetime import datetime
import re

from church_onboarding import OnboardingError


def bind_verified_identity(
    db, *, issuer: str, subject: str, email: str, verified_at: datetime
):
    """Return a stable account ID, rejecting an email owned by another identity."""
    email = email.strip().lower()
    if not issuer.strip() or not subject.strip() or not email or verified_at.utcoffset() is None:
        raise OnboardingError("Identidade indisponível.")

    with db.transaction():
        existing = db.execute(
            """
            SELECT a.id, a.verified_email
            FROM scalify_onboarding.account_identities i
            JOIN scalify_onboarding.accounts a ON a.id = i.account_id
            WHERE i.issuer = %s AND i.subject = %s
            """,
            (issuer, subject),
        ).fetchone()
        if existing is not None:
            account_id, verified_email = existing
            if email != verified_email:
                raise OnboardingError("Atualize seu e-mail antes de continuar.")
            return account_id

        account = db.execute(
            """
            INSERT INTO scalify_onboarding.accounts (verified_email, email_verified_at)
            VALUES (%s, %s)
            ON CONFLICT (verified_email) DO NOTHING
            RETURNING id
            """,
            (email, verified_at),
        ).fetchone()
        if account is None:
            # Another sign-in can finish creating the same identity while this
            # transaction waits for the unique email constraint.
            existing = db.execute(
                """
                SELECT a.id FROM scalify_onboarding.accounts a
                JOIN scalify_onboarding.account_identities i ON i.account_id = a.id
                WHERE a.verified_email = %s AND i.issuer = %s AND i.subject = %s
                """,
                (email, issuer, subject),
            ).fetchone()
            if existing is None:
                raise OnboardingError("Identidade indisponível.")
            return existing[0]

        account_id = account[0]
        identity = db.execute(
            """
            INSERT INTO scalify_onboarding.account_identities (issuer, subject, account_id)
            VALUES (%s, %s, %s)
            ON CONFLICT (issuer, subject) DO NOTHING
            RETURNING account_id
            """,
            (issuer, subject, account_id),
        ).fetchone()
        if identity is None:
            raise OnboardingError("Identidade indisponível.")
        return account_id


def brazilian_whatsapp(value):
    if re.fullmatch(r"[+0-9 ()-]+", value) is None:
        return None
    digits = re.sub(r"[^0-9]", "", value)
    if len(digits) == 11:
        digits = "55" + digits
    return "+" + digits if re.fullmatch(r"55[1-9][0-9]9[0-9]{8}", digits) else None


def register_account_profile(db, account_id, first_name, last_name, whatsapp, login_name):
    first_name, last_name = first_name.strip(), last_name.strip()
    phone = brazilian_whatsapp(whatsapp.strip())
    login = login_name.strip().lower()
    if not first_name or not last_name or not phone or not re.fullmatch(r"[a-z][a-z0-9_.-]{2,31}", login):
        raise OnboardingError("Confira nome, sobrenome, WhatsApp e usuário.")
    with db.transaction():
        record = db.execute(
            """
            INSERT INTO scalify_onboarding.account_profiles
                (account_id, first_name, last_name, whatsapp, login_name)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT DO NOTHING
            RETURNING account_id
            """,
            (account_id, first_name, last_name, phone, login),
        ).fetchone()
        if record is None:
            existing = db.execute(
                """
                SELECT 1 FROM scalify_onboarding.account_profiles
                WHERE account_id = %s AND first_name = %s AND last_name = %s
                  AND whatsapp = %s AND login_name = %s
                """,
                (account_id, first_name, last_name, phone, login),
            ).fetchone()
            if existing is None:
                raise OnboardingError("Não foi possível cadastrar o perfil. Confira o usuário e o WhatsApp.")


def login_email(db, identifier):
    """Resolve a login alias inside the server without returning it to the browser."""
    value = identifier.strip().lower()
    if "@" in value:
        condition, parameter = "a.verified_email = %s", value
    elif phone := brazilian_whatsapp(value):
        condition, parameter = "p.whatsapp = %s", phone
    else:
        condition, parameter = "p.login_name = %s", value
    row = db.execute(
        f"""
        SELECT a.verified_email
        FROM scalify_onboarding.accounts a
        JOIN scalify_onboarding.account_profiles p ON p.account_id = a.id
        WHERE {condition}
        """,
        (parameter,),
    ).fetchone()
    return row[0] if row else None
