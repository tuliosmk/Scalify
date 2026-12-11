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


def published_schedule(db, account_id, church_id, department_id, role):
    """List published events in the requested, currently granted profile."""
    profile = resolve_church_profile(db, account_id, church_id, department_id, role)
    rows = db.execute(
        """
        SELECT e.department_id, e.id, e.event_date, e.title, d.name, a.duty,
               p.first_name, p.last_name, a.account_id = %s AS is_own
        FROM scalify_onboarding.schedule_events e
        JOIN scalify_onboarding.departments d
          ON (d.church_id, d.id) = (e.church_id, e.department_id)
        LEFT JOIN scalify_onboarding.schedule_assignments a
          ON (a.church_id, a.department_id, a.event_id) = (e.church_id, e.department_id, e.id)
        LEFT JOIN scalify_onboarding.account_profiles p ON p.account_id = a.account_id
        WHERE e.church_id = %s AND e.published_at <= statement_timestamp()
          AND (
              (%s = 'admin' AND EXISTS (
                  SELECT 1 FROM scalify_onboarding.church_admins g
                  WHERE g.church_id = e.church_id AND g.account_id = %s
              )) OR (e.department_id = %s AND EXISTS (
                  SELECT 1 FROM scalify_onboarding.department_roles g
                  WHERE (g.church_id, g.department_id) = (e.church_id, e.department_id)
                    AND g.account_id = %s AND g.role = %s
              ))
          )
        ORDER BY e.event_date, e.title, d.name, d.id, e.id, a.duty, a.id
        """,
        (account_id, profile.church_id, profile.role, account_id, profile.department_id,
         account_id, profile.role),
    ).fetchall()
    events = {}
    for department_id, event_id, date, title, department, duty, first_name, last_name, own in rows:
        event = events.setdefault((department_id, event_id), {
            "date": date.isoformat(), "title": title, "department": department, "assignments": [],
        })
        if duty:
            event["assignments"].append({
                "duty": duty,
                "name": " ".join(filter(None, (first_name, last_name))),
                "own": own,
            })
    return {"church": profile.church_name, "department": profile.department_name,
            "events": list(events.values())}
