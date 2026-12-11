"use strict";

const forms = [...document.querySelectorAll("form")];
const choice = document.querySelector("#choose-action");
const restart = document.querySelector("#restart");
const resend = document.querySelector("#resend-code");
const resendHint = document.querySelector("#resend-hint");
const verifyForm = document.querySelector("#verify-code");
const status = document.querySelector("#onboarding-status");
const churchAccess = document.querySelector("#church-access");
const churchSelect = document.querySelector("#setup-church");
const departmentSelect = document.querySelector("#invite-department");
const setup = document.querySelector("#setup-department");
const invite = document.querySelector("#send-invite");
const inviteResult = document.querySelector("#invite-result");
const schedule = document.querySelector("#church-schedule");
const scheduleTitle = document.querySelector("#church-schedule-title");
const churchEvents = document.querySelector("#church-events");
let scheduleRequest = 0;
let departments = [];
let config;
let action;
let email;
let registration;
let inviteCode;
let identifier;
let accessToken;
let otpDeadline = 0;
let otpTimer;
let submitting = false;
let verifyDeadline = 0;
let verifyTimer;
function refreshVerify() {
  const button = verifyForm.querySelector('[type="submit"]');
  button.disabled = submitting || Date.now() < verifyDeadline;
  if (Date.now() >= verifyDeadline) clearInterval(verifyTimer);
}
function throttleVerify(wait) {
  verifyDeadline = Date.now() + Math.max(60, wait) * 1000;
  clearInterval(verifyTimer);
  refreshVerify();
  verifyTimer = setInterval(refreshVerify, 250);
}

function refreshResend() {
  const seconds = Math.max(0, Math.ceil((otpDeadline - Date.now()) / 1000));
  resend.disabled = submitting || seconds > 0;
  resend.textContent = seconds ? `Reenviar código em ${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}` : "Reenviar código";
  if (!seconds) clearInterval(otpTimer);
}

function startResend(wait = 60) {
  otpDeadline = Date.now() + Math.max(60, wait) * 1000;
  clearInterval(otpTimer);
  refreshResend();
  otpTimer = setInterval(refreshResend, 250);
}

function stopResend() {
  clearInterval(otpTimer);
  otpDeadline = 0;
  refreshResend();
}

function show(element, message = "") {
  for (const panel of [choice, ...forms]) panel.hidden = panel !== element;
  churchAccess.hidden = element !== churchAccess;
  scheduleRequest++;
  schedule.hidden = true;
  churchEvents.replaceChildren();
  restart.hidden = element === choice;
  status.textContent = message;
  if (element !== verifyForm) { stopResend(); verifyDeadline = 0; clearInterval(verifyTimer); }
  element?.querySelector("input, button:not([disabled])")?.focus();
}

async function jsonRequest(url, headers = {}, payload) {
  const options = {cache: "no-store", credentials: "omit", redirect: "error"};
  if (payload !== undefined) {
    Object.assign(options, {
      method: "POST",
      headers: {"Content-Type": "application/json", ...headers},
      body: JSON.stringify(payload),
    });
  }
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || data.msg || data.message || "Não foi possível continuar. Tente novamente.");
    error.status = response.status;
    const wait = Number(response.headers.get("Retry-After") || data.retry_after);
    error.retryAfter = Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : 60;
    throw error;
  }
  return data;
}

function auth(endpoint, payload) {
  return jsonRequest(config.auth_url + "/" + endpoint, {apikey: config.publishable_key}, payload);
}

function onboarding(endpoint, payload) {
  return jsonRequest("/api/onboarding/" + endpoint, {Authorization: "Bearer " + accessToken}, payload);
}

function onSubmit(id, submit) {
  const form = document.getElementById(id);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submitting || (id === "verify-code" && Date.now() < verifyDeadline)) return;
    submitting = true;
    const button = form.querySelector("button");
    button.disabled = true;
    refreshResend();
    restart.disabled = true;
    form.setAttribute("aria-busy", "true");
    status.textContent = "Aguarde…";
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Não foi possível continuar.";
    } finally {
      form.removeAttribute("aria-busy");
      button.disabled = false;
      restart.disabled = false;
      submitting = false;
      refreshResend();
      refreshVerify();
    }
  });
}

choice.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  action = button.dataset.action;
  if (action === "accept-invite") {
    show(document.querySelector("#invite-code-first"));
    return;
  }
  if (action === "login") {
    show(document.querySelector("#request-login"));
    return;
  }
  if (accessToken) {
    show(document.getElementById(action));
    return;
  }
  document.querySelector("#chosen-action").textContent = button.querySelector("span").textContent;
  show(document.querySelector("#request-code"));
});

restart.addEventListener("click", () => {
  accessToken = email = action = registration = identifier = inviteCode = undefined;
  for (const form of forms) form.reset();
  resendHint.textContent = "";
  inviteResult.textContent = '';
  inviteResult.hidden = true;
  show(choice);
});

async function requestOtp(retrying = false) {
  const login = action === "login";
  resendHint.textContent = login ? "" : email;
  try {
    if (login) await jsonRequest("/api/onboarding/request-login", {}, {identifier});
    else await auth("otp", {email, create_user: true});
  } catch (error) {
    if (error.status === 429) {
      show(verifyForm, "Aguarde para solicitar outro código. Confira também se o código anterior chegou.");
      startResend(error.retryAfter);
      return;
    }
    throw new Error("Não foi possível enviar o código agora. Tente novamente.");
  }
  show(verifyForm, login
    ? "Se a conta estiver cadastrada, o código chegará ao e-mail vinculado."
    : retrying ? "Novo código enviado. Confira seu e-mail." : "Enviamos um código ao seu e-mail.");
  startResend();
}

onSubmit("invite-code-first", async ({code}) => {
  const candidate = code.trim();
  await jsonRequest("/api/onboarding/check-invite", {}, {code: candidate});
  inviteCode = candidate;
  document.querySelector("#chosen-action").textContent = "Complete seu cadastro";
  show(document.querySelector("#request-code"), "Convite válido. Complete seus dados e confirme seu e-mail.");
});

onSubmit("request-code", async fields => {
  const {email: submittedEmail, ...profile} = fields;
  email = submittedEmail.trim();
  registration = profile;
  if (action === "accept-invite") await jsonRequest("/api/onboarding/check-invite", {}, {code: inviteCode, email});
  await requestOtp();
});

onSubmit("request-login", async fields => {
  identifier = fields.identifier.trim();
  resendHint.textContent = "";
  await requestOtp();
});

resend.addEventListener("click", async () => {
  if (submitting || Date.now() < otpDeadline || !action) return;
  submitting = true;
  restart.disabled = true;
  verifyForm.querySelector('[type="submit"]').disabled = true;
  resend.disabled = true;
  resend.textContent = "Enviando…";
  status.textContent = "Aguarde…";
  try {
    await requestOtp(true);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submitting = false;
    restart.disabled = false;
    refreshVerify();
    refreshResend();
  }
});

onSubmit("verify-code", async ({token}) => {
  token = token.trim();
  let session;
  try {
    session = action === "login"
      ? await jsonRequest("/api/onboarding/verify-login", {}, {identifier, token})
      : await auth("verify", {email, token, type: "email"});
  } catch (error) {
    if (error.status === 429) { throttleVerify(error.retryAfter); throw new Error("Muitas tentativas. Aguarde antes de tentar novamente."); }
    if ([400, 401, 403, 422].includes(error.status)) throw new Error("Código inválido ou expirado. Confira o código ou solicite outro.");
    throw new Error("Não foi possível verificar o código agora. Tente novamente.");
  }
  if (!session.access_token) throw new Error("Não foi possível confirmar a sessão.");
  accessToken = session.access_token;
  let context;
  try {
    context = await onboarding("session", {});
    if (registration) await onboarding("register-profile", registration);
  } catch (error) {
    accessToken = undefined;
    show(document.querySelector(action === "login" ? "#request-login" : "#request-code"));
    throw error;
  }
  if (action === "login") {
    showChurchAccess(context);
  } else if (action === "accept-invite") {
    const result = await onboarding("accept-invite", {code: inviteCode});
    const context = await onboarding("session", {});
    showChurchAccess(context, "Convite aceito com sucesso.");
    const joined = context.profiles.find(p => p.church_id === result.church_id && p.department_id === result.department_id && p.role === "volunteer");
    if (joined) await openSchedule(joined);
  } else {
    show(document.getElementById(action));
  }
});

for (const [id, success] of [
  ["create-church", "Igreja cadastrada com sucesso."],
  ["accept-invite", "Convite aceito com sucesso."],
]) {
  onSubmit(id, async fields => {
    const result = await onboarding(id, Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])));
    document.getElementById(id).reset();
    const session = await onboarding("session", {});
    showChurchAccess(session, success);
    const joined = id === "accept-invite" && session.profiles.find(p =>
      p.church_id === result.church_id && p.department_id === result.department_id && p.role === "volunteer"
    );
    if (joined) await openSchedule(joined);
  });
}

function showChurchAccess(session, message = "") {
  const roles = {admin: "Admin", leader: "Líder", supervisor: "Supervisor", volunteer: "Voluntário"};
  const list = document.querySelector("#church-profiles");
  list.replaceChildren(...session.profiles.map(profile => {
    const item = document.createElement("li");
    const label = [profile.church_name, profile.department_name, roles[profile.role]].filter(Boolean).join(" · ");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Ver escalas";
    button.setAttribute("aria-label", "Ver escalas de " + label);
    button.addEventListener("click", () => openSchedule(profile));
    const context = document.createElement("span");
    context.textContent = label;
    item.append(context, button);
    return item;
  }));
  const selectedChurch = churchSelect.value;
  churchSelect.replaceChildren(...session.profiles.filter(p => p.role === "admin").map(p =>
    new Option(p.church_name, p.church_id)
  ));
  if ([...churchSelect.options].some(option => option.value === selectedChurch)) {
    churchSelect.value = selectedChurch;
  }
  departments = session.departments.filter(d => session.profiles.some(p => p.church_id === d.church_id && (p.role === 'admin' || (p.role === 'leader' && p.department_id === d.id))));
  show(churchAccess, message);
  setup.hidden = churchSelect.options.length === 0;
  updateDepartments();
}

async function openSchedule(profile) {
  const request = ++scheduleRequest;
  schedule.hidden = true;
  churchEvents.replaceChildren();
  status.textContent = "Carregando escalas…";
  try {
    const {church, department, events} = await onboarding("schedule", {
      church_id: profile.church_id, department_id: profile.department_id, role: profile.role,
    });
    if (request !== scheduleRequest) return;
    scheduleTitle.textContent = ["Escalas", church, department].filter(Boolean).join(" · ");
    if (events.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "Nenhuma escala publicada neste contexto.";
      churchEvents.append(empty);
    }
    for (const event of events) {
      const card = document.createElement("article");
      const title = document.createElement("h4");
      title.textContent = event.title;
      const details = document.createElement("p");
      details.textContent = event.date.split("-").reverse().join("/") + " · " + event.department;
      card.append(title, details);
      if (event.assignments.length) {
        const assignments = document.createElement("ul");
        for (const assignment of event.assignments) {
          const item = document.createElement("li");
          item.textContent = [assignment.duty, assignment.name, assignment.own && "Sua atribuição"]
            .filter(Boolean).join(" · ");
          assignments.append(item);
        }
        card.append(assignments);
      }
      churchEvents.append(card);
    }
    schedule.hidden = false;
    scheduleTitle.focus();
    status.textContent = "";
  } catch (error) {
    if (request === scheduleRequest) status.textContent = error.message;
  }
}

function updateDepartments() {
  const fixedDepartment = departments.length === 1 && churchSelect.options.length === 0;
  const options = departments.map(d => new Option(d.church_name + " · " + d.name, d.church_id + ":" + d.id));
  departmentSelect.replaceChildren(...(fixedDepartment ? options : [new Option("Selecione o departamento", ""), ...options]));
  departmentSelect.disabled = fixedDepartment;
  invite.hidden = departments.length === 0;
  inviteResult.textContent = "";
  inviteResult.hidden = true;
}

departmentSelect.addEventListener("change", () => {
  inviteResult.textContent = "";
  inviteResult.hidden = true;
});

onSubmit("setup-department", async fields => {
  await onboarding("create-department", fields);
  setup.elements.namedItem("name").value = "";
  showChurchAccess(await onboarding("session", {}), "Departamento criado.");
});

onSubmit("send-invite", async fields => {
  const department = departments.find(item => item.church_id + ":" + item.id === departmentSelect.value);
  if (invite.hidden || !department) throw new Error("Selecione o departamento do convite.");
  const result = await onboarding("issue-invite", {
    recipient_email: fields.recipient_email,
    church_id: department.church_id,
    department_id: department.id,
  });
  inviteResult.textContent = (result.delivery === "sent" ? "Convite enviado por e-mail. " : result.delivery === "failed" ? "Não foi possível enviar o e-mail. Compartilhe o código manualmente. " : "Envio por e-mail não configurado. Compartilhe o código manualmente. ") + "Código do convite: " + result.code;
  inviteResult.hidden = false;
  status.textContent = "";
});

jsonRequest("/api/onboarding/config").then(data => {
  config = data;
  show(choice);
}).catch(() => {
  status.textContent = "O cadastro de igrejas está indisponível no momento.";
});
