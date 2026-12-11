"""Seed one synthetic published event in the existing Horizonte staging church."""

import argparse
import os
from uuid import UUID

STAGING_PROJECT = "xdikwkqufwbmpbqqtrms"
EVENT_ID = UUID("2d1d248c-fd30-4d5f-88c4-2cc9a23efbc1")
ASSIGNMENT_ID = UUID("a770df89-e3ee-4470-9905-e21124dbcb21")


def seed_horizonte(db, church_id, department_id, volunteer_id):
    with db.transaction():
        eligible = db.execute(
            """
            SELECT 1 FROM scalify_onboarding.churches c
            JOIN scalify_onboarding.departments d ON d.church_id = c.id
            JOIN scalify_onboarding.department_roles r
              ON (r.church_id, r.department_id) = (d.church_id, d.id)
            WHERE c.id = %s AND c.name = 'Igreja Horizonte'
              AND d.id = %s AND d.name = 'Mídia'
              AND r.account_id = %s AND r.role = 'volunteer'
            """,
            (church_id, department_id, volunteer_id),
        ).fetchone()
        if not eligible:
            raise ValueError("A igreja, o departamento e a conta Voluntária de QA devem estar vinculados.")

        db.execute(
            """
            INSERT INTO scalify_onboarding.schedule_events
                (church_id, department_id, id, event_date, title, published_at)
            VALUES (%s, %s, %s, CURRENT_DATE + 7, 'Culto Horizonte QA', now())
            ON CONFLICT (church_id, department_id, id) DO NOTHING
            """,
            (church_id, department_id, EVENT_ID),
        )
        event = db.execute(
            """
            SELECT title, published_at IS NOT NULL
            FROM scalify_onboarding.schedule_events
            WHERE (church_id, department_id, id) = (%s, %s, %s)
            """,
            (church_id, department_id, EVENT_ID),
        ).fetchone()
        if event != ("Culto Horizonte QA", True):
            raise ValueError("O identificador do evento de QA já está em uso.")

        db.execute(
            """
            INSERT INTO scalify_onboarding.schedule_assignments
                (church_id, department_id, event_id, id, account_id, duty)
            VALUES (%s, %s, %s, %s, %s, 'Foto')
            ON CONFLICT (church_id, department_id, event_id, id) DO NOTHING
            """,
            (church_id, department_id, EVENT_ID, ASSIGNMENT_ID, volunteer_id),
        )
        assignment = db.execute(
            """
            SELECT account_id, duty FROM scalify_onboarding.schedule_assignments
            WHERE (church_id, department_id, event_id, id) = (%s, %s, %s, %s)
            """,
            (church_id, department_id, EVENT_ID, ASSIGNMENT_ID),
        ).fetchone()
        if assignment != (volunteer_id, "Foto"):
            raise ValueError("A atribuição de QA já pertence a outra conta.")


def main():
    from psycopg import connect
    from psycopg.conninfo import conninfo_to_dict

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--church", type=UUID, required=True)
    parser.add_argument("--department", type=UUID, required=True)
    parser.add_argument("--volunteer", type=UUID, required=True)
    args = parser.parse_args()
    dsn = os.environ.get("VERBO_JANGA_DATABASE_URL", "")
    target = conninfo_to_dict(dsn)
    direct = target.get("host") == f"db.{STAGING_PROJECT}.supabase.co"
    pooled = (target.get("host", "").endswith(".pooler.supabase.com")
              and target.get("user", "").endswith("." + STAGING_PROJECT))
    if not (direct or pooled) or target.get("hostaddr") or target.get("service"):
        parser.error("Use a conexão direta ou pooler do projeto Scalify Testes.")
    with connect(dsn, sslmode="verify-full", connect_timeout=8) as db:
        seed_horizonte(db, args.church, args.department, args.volunteer)
    print("Culto Horizonte QA pronto.")


if __name__ == "__main__":
    main()
