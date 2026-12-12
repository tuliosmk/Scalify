FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 10001 --create-home scalify

COPY app.js style.css index.html server.py notifications.py avatar_store.py cloud_store.py sample.json start.sh CHANGELOG.md scalify-icone-01.svg ./
COPY onboarding_auth.py church_identity.py church_onboarding.py church_profiles.py ./
COPY church-onboarding.html church-onboarding.css church-onboarding.js ./
COPY onboarding_invite_mail.py municipality_catalog.py municipality-select.js municipios-ibge.json ./
COPY manifest.webmanifest pwa.js sw.js scalify-192.png scalify-512.png ./
COPY scalify-tokens.css ./
COPY assets/ ./assets/
COPY previa-perfis.html previa-perfis.css previa-perfis.js ./
USER scalify
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=12s --start-period=15s --retries=3 \
    CMD ["python", "-c", "import json, urllib.request; r=urllib.request.urlopen('http://127.0.0.1:8000/health/ready', timeout=10); assert json.load(r).get('status') == 'ok'"]
CMD ["sh", "/app/start.sh"]
