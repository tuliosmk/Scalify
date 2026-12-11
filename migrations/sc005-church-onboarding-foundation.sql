-- Additive schema for church onboarding. Existing application data is untouched.
BEGIN;

CREATE SCHEMA scalify_onboarding;
REVOKE ALL ON SCHEMA scalify_onboarding FROM PUBLIC;

CREATE TABLE scalify_onboarding.accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    verified_email text NOT NULL CHECK (verified_email = lower(btrim(verified_email)) AND verified_email <> ''),
    email_verified_at timestamptz NOT NULL,
    UNIQUE (verified_email)
);

CREATE TABLE scalify_onboarding.account_profiles (
    account_id uuid PRIMARY KEY REFERENCES scalify_onboarding.accounts (id),
    first_name text NOT NULL CHECK (btrim(first_name) <> ''),
    last_name text NOT NULL CHECK (btrim(last_name) <> ''),
    whatsapp text NOT NULL UNIQUE CHECK (whatsapp ~ '^[+]55[1-9][0-9]9[0-9]{8}$'),
    login_name text NOT NULL UNIQUE CHECK (login_name ~ '^[a-z][a-z0-9_.-]{2,31}$')
);

CREATE TABLE scalify_onboarding.account_identities (
    issuer text NOT NULL CHECK (btrim(issuer) <> ''),
    subject text NOT NULL CHECK (btrim(subject) <> ''),
    account_id uuid NOT NULL UNIQUE REFERENCES scalify_onboarding.accounts (id),
    PRIMARY KEY (issuer, subject)
);

CREATE TABLE scalify_onboarding.churches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> ''),
    city text NOT NULL CHECK (btrim(city) <> ''),
    state_code text NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
    owner_account_id uuid NOT NULL REFERENCES scalify_onboarding.accounts (id)
);

CREATE TABLE scalify_onboarding.departments (
    church_id uuid NOT NULL REFERENCES scalify_onboarding.churches (id),
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> ''),
    PRIMARY KEY (church_id, id)
);

CREATE TABLE scalify_onboarding.memberships (
    church_id uuid NOT NULL REFERENCES scalify_onboarding.churches (id),
    account_id uuid NOT NULL REFERENCES scalify_onboarding.accounts (id),
    PRIMARY KEY (church_id, account_id)
);

CREATE TABLE scalify_onboarding.church_admins (
    church_id uuid NOT NULL,
    account_id uuid NOT NULL,
    PRIMARY KEY (church_id, account_id),
    FOREIGN KEY (church_id, account_id)
        REFERENCES scalify_onboarding.memberships (church_id, account_id)
);

CREATE TABLE scalify_onboarding.department_roles (
    church_id uuid NOT NULL,
    department_id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL CHECK (role IN ('leader', 'supervisor', 'volunteer')),
    PRIMARY KEY (church_id, department_id, account_id, role),
    FOREIGN KEY (church_id, department_id)
        REFERENCES scalify_onboarding.departments (church_id, id),
    FOREIGN KEY (church_id, account_id)
        REFERENCES scalify_onboarding.memberships (church_id, account_id)
);

ALTER TABLE scalify_onboarding.churches
    ADD CONSTRAINT owner_is_church_admin
    FOREIGN KEY (id, owner_account_id)
    REFERENCES scalify_onboarding.church_admins (church_id, account_id)
    DEFERRABLE INITIALLY DEFERRED;

-- The service stores the SHA-256 digest of a cryptographically random token.
-- Accepted and revoked invites are retained for auditing.
CREATE TABLE scalify_onboarding.volunteer_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    church_id uuid NOT NULL,
    department_id uuid NOT NULL,
    issued_by uuid NOT NULL,
    recipient_email text NOT NULL CHECK (recipient_email = lower(btrim(recipient_email)) AND recipient_email <> ''),
    token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    revoked_at timestamptz CHECK (revoked_at >= created_at),
    accepted_at timestamptz CHECK (accepted_at >= created_at AND accepted_at < expires_at),
    accepted_by uuid,
    CHECK ((accepted_at IS NULL) = (accepted_by IS NULL)),
    CHECK (revoked_at IS NULL OR accepted_at IS NULL),
    FOREIGN KEY (church_id, department_id)
        REFERENCES scalify_onboarding.departments (church_id, id),
    FOREIGN KEY (church_id, issued_by)
        REFERENCES scalify_onboarding.memberships (church_id, account_id),
    FOREIGN KEY (church_id, accepted_by)
        REFERENCES scalify_onboarding.memberships (church_id, account_id)
);

CREATE TABLE scalify_onboarding.schedule_events (
    church_id uuid NOT NULL,
    department_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    event_date date NOT NULL,
    title text NOT NULL CHECK (btrim(title) <> ''),
    published_at timestamptz,
    PRIMARY KEY (church_id, department_id, id),
    FOREIGN KEY (church_id, department_id)
        REFERENCES scalify_onboarding.departments (church_id, id)
);

CREATE TABLE scalify_onboarding.schedule_assignments (
    church_id uuid NOT NULL,
    department_id uuid NOT NULL,
    event_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL,
    duty text NOT NULL CHECK (btrim(duty) <> ''),
    PRIMARY KEY (church_id, department_id, event_id, id),
    FOREIGN KEY (church_id, department_id, event_id)
        REFERENCES scalify_onboarding.schedule_events (church_id, department_id, id),
    FOREIGN KEY (church_id, account_id)
        REFERENCES scalify_onboarding.memberships (church_id, account_id)
);

ALTER TABLE scalify_onboarding.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.account_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.account_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.church_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.department_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.volunteer_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.schedule_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE scalify_onboarding.schedule_assignments ENABLE ROW LEVEL SECURITY;

COMMIT;
