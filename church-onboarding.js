"use strict";

const forms = [...document.querySelectorAll("form")];
const choice = document.querySelector("#choose-action");
const restart = document.querySelector("#restart");
const status = document.querySelector("#onboarding-status");
let config;
let action;
let email;
let registration;
let identifier;
let accessToken;

function show(element, message = "") {
  for (const panel of [choice, ...forms]) panel.hidden = panel !== element;
  restart.hidden = element === choice;
  status.textContent = message;
  element?.querySelector("input, button")?.focus();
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
    status.textContent = "";
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Não foi possível continuar.";
    } finally {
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
  document.querySelector("#chosen-action").textContent = button.textContent;
  show(document.querySelector("#request-code"));
});

restart.addEventListener("click", () => {
  accessToken = email = action = registration = identifier = undefined;
  for (const form of forms) form.reset();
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
  try {
    await onboarding("session", {});
    if (registration) await onboarding("register-profile", registration);
  } catch (error) {
    accessToken = undefined;
    show(document.querySelector(action === "login" ? "#request-login" : "#request-code"));
    throw error;
  }
  show(action === "login" ? choice : document.getElementById(action));
});

for (const [id, success] of [
  ["create-church", "Igreja cadastrada com sucesso."],
  ["accept-invite", "Convite aceito com sucesso."],
]) {
  onSubmit(id, async fields => {
    await onboarding(id, Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()])));
    accessToken = email = action = registration = identifier = undefined;
    for (const form of forms) form.reset();
    show(null, success);
    restart.focus();
  });
}

jsonRequest("/api/onboarding/config").then(data => {
  config = data;
  show(choice);
}).catch(() => {
  status.textContent = "O cadastro de igrejas está indisponível no momento.";
});
