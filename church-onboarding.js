"use strict";

const forms = [...document.querySelectorAll("form")];
const choice = document.querySelector("#choose-action");
const restart = document.querySelector("#restart");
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
let identifier;
let accessToken;

function show(element, message = "") {
  for (const panel of [choice, ...forms]) panel.hidden = panel !== element;
  churchAccess.hidden = element !== churchAccess;
  scheduleRequest++;
  schedule.hidden = true;
  churchEvents.replaceChildren();
  restart.hidden = element === choice;
  status.textContent = message;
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
  if (!response.ok) throw new Error(data.error || data.msg || data.message || "Não foi possível continuar. Tente novamente.");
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
    const button = form.querySelector("button");
    button.disabled = true;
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
    }
  });
}

choice.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  action = button.dataset.action;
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
  accessToken = email = action = registration = identifier = undefined;
  for (const form of forms) form.reset();
  inviteResult.textContent = '';
  inviteResult.hidden = true;
  show(choice);
});

onSubmit("request-code", async fields => {
  const {email: submittedEmail, ...profile} = fields;
  email = submittedEmail.trim();
  registration = profile;
  await auth("otp", {email, create_user: true});
  show(document.querySelector("#verify-code"), "Enviamos um código ao seu e-mail.");
});

onSubmit("request-login", async fields => {
  identifier = fields.identifier.trim();
  await jsonRequest("/api/onboarding/request-login", {}, {identifier});
  show(document.querySelector("#verify-code"), "Se a conta estiver cadastrada, o código chegará ao e-mail vinculado.");
});

onSubmit("verify-code", async ({token}) => {
  token = token.trim();
  const session = action === "login"
    ? await jsonRequest("/api/onboarding/verify-login", {}, {identifier, token})
    : await auth("verify", {email, token, type: "email"});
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
  departments = session.departments;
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
  const options = departments.map(d => new Option(d.church_name + " · " + d.name, d.id));
  departmentSelect.replaceChildren(...(fixedDepartment ? options : [new Option("Selecione o departamento", ""), ...options]));
  departmentSelect.disabled = fixedDepartment;
  invite.hidden = departmentSelect.options.length === 0;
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
  const department = departments.find(item => item.id === departmentSelect.value);
  if (!department) throw new Error("Selecione o departamento do convite.");
  const result = await onboarding("issue-invite", {
    recipient_email: fields.recipient_email,
    church_id: department.church_id,
    department_id: department.id,
  });
  inviteResult.textContent = "Código do convite: " + result.code;
  inviteResult.hidden = false;
  status.textContent = "";
});

jsonRequest("/api/onboarding/config").then(data => {
  config = data;
  show(choice);
}).catch(() => {
  status.textContent = "O cadastro de igrejas está indisponível no momento.";
});
