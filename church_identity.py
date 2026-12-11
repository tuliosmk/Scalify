"""Bind provider-verified identity to an onboarding account.

Call bind_verified_identity only with claims verified by the server against the
configured identity provider. Legacy accounts are never linked by email.
"""

from datetime import datetime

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
