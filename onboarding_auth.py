"""Verify onboarding bearer tokens against the configured Supabase Auth project."""

from dataclasses import dataclass
from datetime import datetime
import json
import re
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID


class OnboardingAuthError(ValueError):
    def __init__(self, message, status, retry_after=None):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


@dataclass(frozen=True)
class VerifiedIdentity:
    issuer: str
    subject: str
    email: str
    verified_at: datetime


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_onboarding_login(authorization, project_ref, publishable_key):
    if not re.fullmatch(r"[a-z0-9]{20}", project_ref) or not publishable_key:
        raise OnboardingAuthError("Cadastro de igrejas indisponível.", 503)

    match = re.fullmatch(r"Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)",
                         authorization or "", re.IGNORECASE)
    if not match or len(authorization) > 8192:
        raise OnboardingAuthError("Entre novamente para continuar.", 401)

    issuer = f"https://{project_ref}.supabase.co/auth/v1"
    request = Request(
        f"{issuer}/user",
        headers={"Authorization": f"Bearer {match[1]}", "apikey": publishable_key,
                 "Accept": "application/json"},
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            payload = response.read(65_537)
            if len(payload) > 65_536:
                raise ValueError("Oversized provider response")
            user = json.loads(payload)
    except HTTPError as error:
        if error.code in (401, 403):
            raise OnboardingAuthError("Entre novamente para continuar.", 401) from error
        raise OnboardingAuthError("Não foi possível verificar seu login agora.", 503) from error
    except (URLError, TimeoutError, ValueError) as error:
        raise OnboardingAuthError("Não foi possível verificar seu login agora.", 503) from error

    try:
        subject = str(UUID(user["id"]))
        email = user["email"].strip().lower()
        verified_at = datetime.fromisoformat(user["email_confirmed_at"])
        if user.get("is_anonymous") or not email or verified_at.utcoffset() is None:
            raise ValueError
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise OnboardingAuthError("Confirme seu e-mail para continuar.", 403) from error
    return VerifiedIdentity(issuer, subject, email, verified_at)


def email_login(project_ref, publishable_key, email, token=None):
    """Send or verify a sign-in code for an existing account."""
    if not re.fullmatch(r"[a-z0-9]{20}", project_ref) or not publishable_key.startswith("sb_publishable_"):
        raise OnboardingAuthError("Cadastro de igrejas indisponível.", 503)
    if token is not None and not re.fullmatch(r"[0-9]{6}", token):
        raise OnboardingAuthError("Código de acesso inválido ou expirado.", 401)
    endpoint = "otp" if token is None else "verify"
    data = ({"email": email, "create_user": False} if token is None
            else {"email": email, "token": token, "type": "email"})
    request = Request(
        f"https://{project_ref}.supabase.co/auth/v1/{endpoint}",
        data=json.dumps(data).encode(),
        headers={"apikey": publishable_key, "Content-Type": "application/json"},
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            if token is None:
                return None
            payload = response.read(65_537)
            if len(payload) > 65_536:
                raise ValueError
            session = json.loads(payload)
            return session["access_token"]
    except HTTPError as error:
        if error.code == 429:
            retry = error.headers.get("Retry-After", "") if error.headers else ""
            wait = int(retry) if re.fullmatch(r"[0-9]{1,5}", retry) else 60
            raise OnboardingAuthError("Muitas tentativas. Aguarde para tentar novamente.", 429, max(60, wait)) from error
        if token is None:
            if error.code in (400, 403, 422):
                # Preserve a neutral response for sign-in addresses the provider does not accept.
                return None
        elif error.code in (400, 401, 403, 422):
            raise OnboardingAuthError("Código de acesso inválido ou expirado.", 401) from error
        raise OnboardingAuthError("Não foi possível acessar sua conta agora.", 503) from error
    except (URLError, TimeoutError, ValueError, KeyError, TypeError) as error:
        raise OnboardingAuthError("Não foi possível acessar sua conta agora.", 503) from error


def password_login(project_ref, publishable_key, email, password):
    """Authenticate using the verified alias's email, without exposing the alias mapping."""
    if not re.fullmatch(r"[a-z0-9]{20}", project_ref) or not publishable_key.startswith("sb_publishable_"):
        raise OnboardingAuthError("Usuário ou senha inválidos.", 401)
    request = Request(
        f"https://{project_ref}.supabase.co/auth/v1/token?grant_type=password",
        data=json.dumps({"email": email, "password": password}).encode(),
        headers={"apikey": publishable_key, "Content-Type": "application/json"},
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            payload = response.read(65_537)
            if len(payload) > 65_536:
                raise ValueError
            session = json.loads(payload)
            token = session["access_token"]
            if not isinstance(token, str) or not token:
                raise ValueError
            return token
    except (HTTPError, URLError, TimeoutError, ValueError, KeyError, TypeError) as error:
        # Provider errors are deliberately neutral, including rate limits;
        # callers cannot distinguish an unknown alias through HTTP status.
        raise OnboardingAuthError("Usuário ou senha inválidos.", 401) from error


def update_password(project_ref, publishable_key, authorization, password):
    """Update the authenticated Supabase account, never storing plaintext locally."""
    if not isinstance(password, str) or not 8 <= len(password) or len(password.encode("utf-8")) > 72:
        raise OnboardingAuthError("Use uma senha de 8 a 72 bytes.", 400)
    if not re.fullmatch(r"[a-z0-9]{20}", project_ref) or not publishable_key.startswith("sb_publishable_"):
        raise OnboardingAuthError("Não foi possível salvar a senha agora.", 503)
    if not re.fullmatch(r"Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", authorization or "", re.IGNORECASE):
        raise OnboardingAuthError("Entre novamente para continuar.", 401)
    request = Request(
        f"https://{project_ref}.supabase.co/auth/v1/user",
        method="PUT", data=json.dumps({"password": password}).encode(),
        headers={"apikey": publishable_key, "Authorization": authorization, "Content-Type": "application/json"},
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=5) as response:
            response.read(65_537)
    except HTTPError as error:
        if error.code in (400, 422):
            raise OnboardingAuthError("A senha não atende aos requisitos ou precisa de nova verificação.", 400) from error
        if error.code in (401, 403):
            raise OnboardingAuthError("Entre novamente para continuar.", 401) from error
        if error.code == 429:
            raise OnboardingAuthError("Muitas tentativas. Aguarde antes de tentar novamente.", 429) from error
        raise OnboardingAuthError("Não foi possível salvar a senha agora.", 503) from error
    except (URLError, TimeoutError, ValueError) as error:
        raise OnboardingAuthError("Não foi possível salvar a senha agora.", 503) from error
