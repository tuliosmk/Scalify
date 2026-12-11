"""Resolve church and role choices from the authenticated account's grants."""

from dataclasses import dataclass
from uuid import UUID

from church_onboarding import OnboardingError


@dataclass(frozen=True)
class ChurchProfile:
    church_id: UUID
    church_name: str
    department_id: UUID | None
    department_name: str | None
    role: str


def church_profiles(db, account_id):
    """Return only the church/department/role combinations granted to the account."""
    rows = db.execute(
        """
        SELECT c.id AS church_id, c.name AS church_name, NULL::uuid AS department_id,
               NULL::text AS department_name, 'admin'::text AS role
        FROM scalify_onboarding.church_admins a
        JOIN scalify_onboarding.churches c ON c.id = a.church_id
        WHERE a.account_id = %s
        UNION ALL
        SELECT c.id, c.name, d.id, d.name, r.role
        FROM scalify_onboarding.department_roles r
        JOIN scalify_onboarding.churches c ON c.id = r.church_id
        JOIN scalify_onboarding.departments d
          ON d.church_id = r.church_id AND d.id = r.department_id
        WHERE r.account_id = %s
        ORDER BY church_name, church_id, department_name NULLS FIRST, department_id, role
        """,
        (account_id, account_id),
    ).fetchall()
    return [
        ChurchProfile(UUID(str(church)), name, UUID(str(dept)) if dept else None, label, role)
        for church, name, dept, label, role in rows
    ]


def resolve_church_profile(db, account_id, church_id, department_id, role):
    """Recheck the active session profile before using it to scope a request."""
    try:
        church_id = UUID(str(church_id))
        department_id = UUID(str(department_id)) if department_id is not None else None
    except ValueError as error:
        raise OnboardingError("Perfil indisponível.") from error

    for profile in church_profiles(db, account_id):
        if (
            profile.church_id == church_id
            and profile.department_id == department_id
            and profile.role == role
        ):
            return profile
    raise OnboardingError("Perfil indisponível.")
