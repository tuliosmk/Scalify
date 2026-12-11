"""Optional, explicit delivery of generated invitation codes."""
from email.message import EmailMessage
import os
import smtplib
import ssl


def send_invite_email(recipient, code):
    host = os.environ.get("SCALIFY_INVITE_SMTP_HOST", "")
    sender = os.environ.get("SCALIFY_INVITE_FROM", "")
    username = os.environ.get("SCALIFY_INVITE_SMTP_USERNAME", "")
    password = os.environ.get("SCALIFY_INVITE_SMTP_PASSWORD", "")
    if not all((host, sender, username, password)):
        return "unconfigured"
    try:
        port = int(os.environ.get("SCALIFY_INVITE_SMTP_PORT", "587"))
        msg = EmailMessage()
        msg["From"] = sender
        msg["To"] = recipient
        msg["Subject"] = "Seu convite para o Scalify"
        msg.set_content("Você recebeu um convite para participar de uma igreja no Scalify.\n\n"
                        "Em Começar > Entrar com código, informe:\n" + code +
                        "\n\nUse o e-mail deste convite. O código expira em 48 horas.")
        context = ssl.create_default_context()
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=8, context=context) as client:
                client.login(username, password)
                client.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=8) as client:
                client.starttls(context=context)
                client.login(username, password)
                client.send_message(msg)
        return "sent"
    except (OSError, ValueError, smtplib.SMTPException):
        return "failed"
