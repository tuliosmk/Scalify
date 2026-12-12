'use strict';

const $ = selector => document.querySelector(selector);
const screen = $('#screen');
const nav = $('#nav');
const mobileNav = $('#mobile-nav');
const mobileNavToggle = $('#mobile-nav-toggle');
const mobileNavItems = $('#mobile-nav-items');
const appHeader = $('.brand');
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--app-header-height', `${entry.target.offsetHeight}px`);
}).observe(appHeader);

mobileNavToggle.onclick = () => openScrollableDialog(mobileNav);
$('#mobile-nav-close').onclick = () => mobileNav.close();
mobileNav.addEventListener('close', () => {
  if (!mobileNavToggle.hidden && mobileNavToggle.offsetWidth) mobileNavToggle.focus();
});
const desktopNavigation = matchMedia('(min-width: 768px)');
const headerActions = $('.brand-actions');
const mobileNavActions = $('#mobile-nav-actions');
function arrangeHeaderActions() {
  const themePicker = $('.theme-picker');
  const logoutButton = $('#logout');
  if (!desktopNavigation.matches && !nav.hidden) {
    if (themePicker.parentElement !== mobileNavActions) mobileNavActions.append(themePicker, logoutButton);
  } else if (themePicker.parentElement !== headerActions) {
    headerActions.prepend(themePicker);
    headerActions.append(logoutButton);
  }
}
desktopNavigation.addEventListener('change', ({matches}) => {
  if (matches && mobileNav.open) mobileNav.close();
  arrangeHeaderActions();
  const filters = $('#schedule-filter-panel');
  if (filters) filters.inert = !matches && !scheduleFiltersExpanded;
});
const icons = {
  "Redação": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M13 21h8\" /> <path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /> </svg>",
  "Foto": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z\" /> <circle cx=\"12\" cy=\"13\" r=\"3\" /> </svg>",
  "Vídeo": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5\" /> <rect x=\"2\" y=\"6\" width=\"14\" height=\"12\" rx=\"2\" /> </svg>",
  "Vídeo Reels": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"m12.296 3.464 3.02 3.956\" /> <path d=\"M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z\" /> <path d=\"M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" /> <path d=\"m6.18 5.276 3.1 3.899\" /> </svg>",
  "Vídeo TV": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"m17 2-5 5-5-5\" /> <rect width=\"20\" height=\"15\" x=\"2\" y=\"7\" rx=\"2\" /> </svg>",
  "Designer": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\" /> <circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" /> </svg>",
  "Supervisão": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\" /> <path d=\"M16 3.128a4 4 0 0 1 0 7.744\" /> <path d=\"M22 21v-2a4 4 0 0 0-3-3.87\" /> <circle cx=\"9\" cy=\"7\" r=\"4\" /> </svg>"
};
const roleNames = {owner:'Owner', admin:'Administrador', supervisor:'Supervisor', volunteer:'Voluntário'};
const administrators = new Set(['owner', 'admin']);
const teamRoles = new Set(['volunteer', 'supervisor']);
const tabs = {schedule:'Escalas', wall:'Mural de trocas', settings:'Configurações'};
let peopleSelection = '';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
const normalize = value => String(value).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const day = value => value.split('-').reverse().join('/');
const month = value => new Intl.DateTimeFormat('pt-BR', {month:'long',year:'numeric',timeZone:'UTC'})
  .format(new Date(value + '-01T12:00:00Z'));
const hero = (title, subtitle) => `<section class="hero"><h1>${title}</h1><p>${subtitle}</p></section>`;
let state = {};
let active = 'schedule';
let compatibleOnly = false;
let scheduleFiltersExpanded = true;

const themes = new Set(['Pure', 'Forest', 'Lavender', 'Blossom', 'Midnight', 'Sage']);
const themeField = $('#theme');
let localTheme;
let pendingTheme;
try { localTheme = localStorage.getItem('scalify-theme'); } catch {}
function applyTheme() {
  const saved = state.user
    ? (pendingTheme?.account === state.user.id ? pendingTheme.selected : state.theme)
    : localTheme;
  const migrated = saved === 'dark' ? 'Forest' : saved;
  const selected = themes.has(migrated) ? migrated : 'Pure';
  document.documentElement.dataset.theme = selected;
  themeField.value = selected;
}

async function saveTheme(change) {
  try {
    while (pendingTheme === change && state.user?.id === change.account) {
      const selected = change.selected;
      try {
        await api('set_theme', {theme:selected});
        if (state.user?.id === change.account) state.theme = selected;
      } catch {
        if (change.selected !== selected) continue;
        if (state.user?.id === change.account) {
          state.theme = selected;
          notice('O tema foi aplicado, mas não foi salvo no perfil. Troque de tema para tentar salvar novamente.', true);
        }
      }
      if (change.selected === selected) break;
    }
  } finally {
    if (pendingTheme === change) pendingTheme = undefined;
  }
}

themeField.onchange = () => {
  const selected = themeField.value;
  if (!state.user) {
    localTheme = selected;
    try { localStorage.setItem('scalify-theme', selected); } catch {}
    applyTheme();
    return;
  }
  const account = state.user.id;
  if (pendingTheme?.account === account) {
    pendingTheme.selected = selected;
    applyTheme();
    return;
  }
  const change = {account, selected};
  pendingTheme = change;
  applyTheme();
  void saveTheme(change);
};
applyTheme();

const avatar = (id, name) => `<span class="avatar" aria-hidden="true">
  ${escape(name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase())}
  ${state.avatars?.[id] ? `<img loading="lazy" alt="" src="/api/avatar/${encodeURIComponent(id)}?v=${encodeURIComponent(state.avatars[id].split('/').pop())}">` : ''}</span>`;
document.addEventListener('error', event => {
  if (event.target.matches?.('.avatar img')) event.target.remove();
}, true);

function openScrollableDialog(dialog) {
  const root = document.documentElement;
  if (!root.classList.contains('dialog-scroll-lock')) {
    const top = window.scrollY;
    root.style.setProperty('--dialog-scroll-top', `-${top}px`);
    root.classList.add('dialog-scroll-lock');
    dialog.addEventListener('close', () => {
      root.classList.remove('dialog-scroll-lock');
      root.style.removeProperty('--dialog-scroll-top');
      window.scrollTo({top, behavior:'instant'});
    }, {once:true});
  }
  dialog.showModal();
}

function releaseDialog(unseen) {
  const releases = state.releases || [];
  if (!releases.length || document.querySelector('.release-dialog')) return;
  const last = releases.findIndex(entry => entry.version === state.seen_release);
  const entries = unseen && last >= 0 ? releases.slice(0,last) : releases;
  if (!entries.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'assignment-dialog release-dialog scroll-dialog';
  dialog.setAttribute('aria-labelledby', 'release-title');
  const renderEntries = (items, limit) => items.map(entry =>
    `<section><h3>v${escape(entry.version)}</h3><ul>${entry.notes.slice(0,limit).map(note =>
      `<li>${escape(note)}</li>`).join('')}</ul></section>`).join('');
  const summary = unseen && (entries.length > 1 || entries[0].notes.length > 3 || releases.length > 1);
  dialog.innerHTML = `<header><h2 id="release-title">${unseen ? 'O que há de novo' : 'Histórico de versões'}</h2></header>
    <div class="dialog-scroll-body" tabindex="0" role="region" aria-label="Notas da versão">${renderEntries(unseen ? entries.slice(0,1) : entries, unseen ? 3 : Infinity)}</div>
    <footer><p class="status error" role="alert"></p><div class="actions">
      ${summary ? '<button type="button" data-release-history>Ver todas as novidades</button>' : ''}
      <button type="button" class="primary" autofocus>${unseen ? 'Continuar' : 'Fechar'}</button>
    </div></footer>`;
  dialog.onclose = () => dialog.remove();
  if (unseen) dialog.oncancel = event => event.preventDefault();
  const more = dialog.querySelector('[data-release-history]');
  if (more) more.onclick = () => {
    const body = dialog.querySelector('.dialog-scroll-body');
    body.innerHTML = renderEntries(releases, Infinity);
    dialog.querySelector('#release-title').textContent = 'Histórico de versões';
    body.scrollTop = 0;
    body.focus({preventScroll:true});
    more.remove();
  };
  dialog.querySelector('.primary').onclick = event => run(event.currentTarget, async () => {
    if (unseen) {
      await api('see_release', {version:releases[0].version});
      state.seen_release = releases[0].version;
    }
    dialog.close();
  }, dialog.querySelector('[role="alert"]'));
  document.body.append(dialog);
  openScrollableDialog(dialog);
}

function profileView() {
  const user = state.user;
  screen.innerHTML = hero('Perfil','Gerencie a foto que aparece nas escalas e no Mural.') + `
    <section class="card panel stack"><div class="profile-photo">${avatar(user.id,user.name)}</div>
    <h2>${escape(user.name)}</h2>
    ${state.avatars_enabled ? `<div id="avatar-form">
      <label>Foto de perfil<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <div class="actions">
      ${state.avatars?.[user.id] ? '<button type="button" id="remove-avatar">Remover foto</button>' : ''}</div>
      <p class="form-error status error" role="alert"></p></div>` :
      '<p class="meta">O armazenamento de fotos ainda não está configurado neste ambiente.</p>'}</section>`;
  if (!state.avatars_enabled) return;
  const field = $('#avatar-form input');
  field.onchange = async () => {
    const [file] = field.files;
    if (!file) return;
    field.value = '';
    const error = $('#avatar-form .form-error');
    error.textContent = '';
    if (file.size > 2_000_000) {
      error.textContent = 'Selecione uma imagem de até 2 MB.';
      return;
    }
    if (file.type && !['image/jpeg','image/png','image/webp'].includes(file.type)) {
      error.textContent = 'Use uma imagem JPG, PNG ou WebP.';
      return;
    }
    field.disabled = true;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 20_000_000) {
        throw new Error('Use uma imagem de até 20 megapixels.');
      }
      if (field.isConnected) editAvatar(image, field);
    } catch (failure) {
      error.textContent = failure instanceof DOMException ? 'Não foi possível abrir a imagem.' : failure.message;
    } finally {
      URL.revokeObjectURL(url);
      field.disabled = false;
    }
  };
  if ($('#remove-avatar')) $('#remove-avatar').onclick = event => run(event.currentTarget, async () => {
    await api('set_avatar', {remove:true});
    await refresh('Foto removida.');
  }, $('#avatar-form .form-error'));
}

function editAvatar(image, opener) {
  const dialog = document.createElement('dialog');
  dialog.className = 'assignment-dialog avatar-editor';
  dialog.setAttribute('aria-labelledby', 'avatar-editor-title');
  dialog.innerHTML = `<h2 id="avatar-editor-title">Ajustar foto de perfil</h2>
    <p id="avatar-editor-help" class="meta">Arraste a foto ou use as setas do teclado para centralizar.</p>
    <canvas width="256" height="256" tabindex="0" aria-label="Prévia circular do recorte"
      aria-describedby="avatar-editor-help"></canvas>
    <label>Zoom<input type="range" min="1" max="4" step="0.05" value="1"></label>
    <p class="form-error status error" role="alert"></p>
    <div class="actions"><button type="button" class="crop-cancel">Cancelar</button>
      <button type="button" class="primary">Salvar foto</button></div>`;
  document.body.append(dialog);
  const canvas = dialog.querySelector('canvas');
  const context = canvas.getContext('2d', {alpha:false});
  const zoom = dialog.querySelector('input');
  const cancel = dialog.querySelector('.crop-cancel');
  const save = dialog.querySelector('.primary');
  const size = canvas.width;
  const baseScale = size / Math.min(image.naturalWidth, image.naturalHeight);
  let x = 0, y = 0;
  let drag;

  function draw() {
    const scale = baseScale * Number(zoom.value);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    const maxX = Math.max(0, (width - size) / 2), maxY = Math.max(0, (height - size) / 2);
    x = Math.max(-maxX, Math.min(x, maxX));
    y = Math.max(-maxY, Math.min(y, maxY));
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (size - width) / 2 + x, (size - height) / 2 + y, width, height);
  }

  zoom.oninput = draw;
  canvas.onpointerdown = event => {
    if (drag || event.button !== 0) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY};
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const pixels = size / canvas.getBoundingClientRect().width;
    x += (event.clientX - drag.x) * pixels;
    y += (event.clientY - drag.y) * pixels;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY};
    draw();
  };
  canvas.onlostpointercapture = () => { drag = undefined; };
  canvas.onkeydown = event => {
    const directions = {ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    x += direction[0];
    y += direction[1];
    draw();
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (save.disabled) event.preventDefault(); };
  dialog.onclose = () => { dialog.remove(); if (opener.isConnected) opener.focus(); };
  save.onclick = () => run(save, async () => {
    cancel.disabled = true;
    canvas.inert = true;
    zoom.disabled = true;
    try {
      const encoded = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
      await api('set_avatar', {image:encoded});
      dialog.close();
      await refresh('Foto atualizada.');
      $('#avatar-form input')?.focus();
    } finally {
      cancel.disabled = false;
      canvas.inert = false;
      zoom.disabled = false;
    }
  }, dialog.querySelector('.form-error'));
  draw();
  dialog.showModal();
}

async function api(path, data) {
  const response = await fetch('/api/' + path, data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'A ação não pôde ser concluída.');
  return value;
}

function notice(message = '', error = false) {
  $('#notice').textContent = message;
  $('#notice').classList.toggle('error', error);
}

const toastDurationMs = 4000;
let toastTimer;

function hideToast() {
  clearTimeout(toastTimer);
  $('#settings-toast').hidden = true;
  $('#toast-message').replaceChildren();
  $('#toast-announcement').textContent = '';
  $('#settings-toast .toast-progress')?.remove();
}

function showToast(title, detail) {
  hideToast();
  const titleNode = document.createElement('strong');
  const detailNode = document.createElement('span');
  titleNode.textContent = title;
  detailNode.textContent = detail;
  $('#settings-toast').hidden = false;
  $('#toast-message').replaceChildren(titleNode, detailNode);
  $('#toast-announcement').textContent = title + '. ' + detail;
  const progress = document.createElement('span');
  progress.className = 'toast-progress';
  progress.setAttribute('aria-hidden', 'true');
  progress.style.setProperty('--toast-duration', `${toastDurationMs}ms`);
  $('#settings-toast').append(progress);
  toastTimer = setTimeout(hideToast, toastDurationMs);
}

$('#toast-dismiss').onclick = hideToast;

async function run(button, fn, errorBox) {
  notice();
  if (errorBox) errorBox.textContent = '';
  button.disabled = true;
  try { await fn(); }
  catch (error) {
    if (errorBox?.isConnected) errorBox.textContent = error.message;
    else notice(error.message, true);
  }
  finally { button.disabled = false; }
}

async function refresh(message) {
  state = await api('state');
  applyTheme();
  render();
  notice(message);
  if (state.user?.must_change_password) return;
  if (state.user && new URLSearchParams(location.search).has('notificacoes')) {
    history.replaceState(null, '', location.pathname);
    $('#notifications-bell').click();
  } else if (state.user && !$('#notifications-dialog').open && state.releases?.[0]?.version !== state.seen_release) {
    releaseDialog(true);
  }
}

const activeProfileSelect = $('#active-profile');
const activeProfileNames = {admin:'Admin', leader:'Líder', supervisor:'Supervisor', volunteer:'Voluntário'};
const profileKey = ({church_id, department_id, role}) => JSON.stringify([church_id, department_id, role]);

activeProfileSelect.onchange = event => run(event.currentTarget, async () => {
  const profile = state.profiles.find(item => profileKey(item) === activeProfileSelect.value);
  if (!profile) return;
  const {church_id, department_id, role} = profile;
  await api('select_profile', {church_id, department_id, role});
  active = 'schedule';
  peopleSelection = '';
  await refresh();
}, null).finally(renderProfileSelect);

function renderProfileSelect() {
  const profiles = state.profiles || [];
  activeProfileSelect.hidden = !state.user || Boolean(state.user.must_change_password) || profiles.length < 2;
  if (activeProfileSelect.hidden) return;
  const placeholder = new Option('Selecione o perfil', '');
  placeholder.disabled = true;
  activeProfileSelect.replaceChildren(placeholder, ...profiles.map(profile =>
    new Option([activeProfileNames[profile.role], profile.department_name].filter(Boolean).join(' · '), profileKey(profile))
  ));
  activeProfileSelect.value = state.active_profile ? profileKey(state.active_profile) : '';
}

function render() {
  const user = state.user;
  $('.identity small').textContent = user ? 'Mídia Verbo Janga' : 'Painel de Escalas';
  document.title = user ? 'Scalify | Mídia Verbo Janga' : 'Scalify | Painel de Escalas';
  renderProfileSelect();
  const needsPassword = Boolean(user?.must_change_password);
  $('#logout').hidden = !user || needsPassword;
  $('#notifications-bell').hidden = !user || needsPassword;
  updateNotificationCount();
  $('.brand').classList.toggle('brand--login', !user);
  nav.hidden = !user || needsPassword;
  mobileNavToggle.hidden = nav.hidden;
  appHeader.classList.toggle('brand--authenticated', !nav.hidden);
  arrangeHeaderActions();
  if (nav.hidden && mobileNav.open) mobileNav.close();
  const profile = $('#profile');
  const version = $('#release-version');
  profile.hidden = !user || needsPassword;
  version.hidden = !user || !state.releases?.length;
  if (user) {
    profile.innerHTML = `${avatar(user.id,user.name)} <span>${escape(user.name)}</span>`;
    profile.setAttribute('aria-label', 'Abrir perfil de ' + user.name);
    profile.onclick = () => { active = 'profile'; render(); };
    if (!version.hidden) version.textContent = 'v' + state.releases[0].version;
    version.onclick = () => releaseDialog(false);
  }
  if (!user) {
    screen.innerHTML = `<section class="login card panel" aria-labelledby="login-title">
      <div class="login-brand"><img src="/scalify-icone-01.svg" alt="" width="52" height="52"><span>Scalify</span></div>
      <h1 id="login-title">Painel de Escalas</h1>
      <p class="meta">Consulte suas escalas e acompanhe os pedidos de troca.</p>
      <form id="login"><input type="hidden" name="mode" value="auto"><label>E-mail, WhatsApp ou usuário<input name="login" autocomplete="username" placeholder="Seu identificador" maxlength="254" required></label>
      <label for="login-password">Senha</label><div class="password-field"><input id="login-password" type="password" name="password" autocomplete="current-password" placeholder="Sua senha" required><button id="login-eye" type="button" aria-controls="login-password" aria-label="Mostrar senha" aria-pressed="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></svg></button></div>
      <button class="primary" type="submit">Entrar</button><p class="form-error status error" role="alert"></p></form><p><button type="button" id="login-mode" class="login-mode-link" aria-pressed="false">Acessar conta anterior (usuário e senha)</button></p><p id="login-mode-note" class="meta" hidden>Modo conta anterior: informe apenas o usuário e a senha da conta antiga.</p><p><a id="login-recovery" href="/comecar?acao=recuperar">Esqueci minha senha / Entrar com código</a></p><p><a href="/comecar">Criar igreja / Entrar com convite</a></p>
      ${state.demo ? '<p class="meta">Teste com admin, rebeca ou cassia. Use a senha do seu ambiente de demonstração.</p>' : ''}</section>`;
    $('#login-mode').onclick = () => {
      if ($('#login button[type=submit]').disabled) return;
      const form = $('#login'), mode = form.elements.namedItem('mode'), legacy = mode.value !== 'legacy';
      mode.value = legacy ? 'legacy' : 'auto';
      $('#login-mode').setAttribute('aria-pressed', String(legacy));
      $('#login-mode').textContent = legacy ? 'Voltar ao acesso padrão' : 'Acessar conta anterior (usuário e senha)';
      $('#login-mode-note').hidden = !legacy;
      $('#login').querySelector('.form-error').textContent = '';
      $('#login-password').value = '';
      if ($('#login-password').type !== 'password') $('#login-eye').click();
      form.elements.namedItem('login').focus();
    };
    $('#login-recovery').onclick = () => {
      try { sessionStorage.setItem('scalify-recovery-identifier', $('#login').elements.namedItem('login').value); } catch {}
    };
    $('#login-eye').onclick = () => {
      const field = $('#login-password'), eye = $('#login-eye'), visible = field.type === 'password';
      field.type = visible ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(visible));
      eye.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
      eye.querySelector('svg').innerHTML = visible ? '<path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A12 12 0 0 1 12 5c6.2 0 10 7 10 7a15 15 0 0 1-2.2 2.9M6.6 6.6C3.7 8.6 2 12 2 12s3.8 7 10 7c1.6 0 3-0.4 4.4-1.1"/>' : '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>';
    };
    bind('login', async fields => {
      const result = await api('unified-login', {...fields, device:localStorage.getItem('scalify.push.device')});
      if (result.redirect === '/igreja') { location.replace('/igreja'); return; }
      active = 'schedule'; await refresh();
    });
    return;
  }
  if (needsPassword) {
    const passwordField = (id, name, label, description, constraints) => `
      <label for="${id}">${label}</label>
      <div class="password-field">
        <input id="${id}" name="${name}" type="password" autocomplete="new-password" maxlength="128" aria-describedby="${description}" ${constraints} required>
        <button type="button" aria-controls="${id}" aria-label="Mostrar ${label.toLowerCase()}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>
          </svg><span>Mostrar</span>
        </button>
      </div>`;
    screen.innerHTML = `<section class="login card panel" aria-labelledby="new-password-title">
      <div class="login-brand"><img src="/scalify-icone-01.svg" alt="" width="52" height="52"><span>Scalify</span></div>
      <h1 id="new-password-title">Crie sua nova senha</h1>
      <p class="meta">Escolha uma senha diferente da temporária para acessar suas escalas.</p>
      <form id="new-password">
        <div class="password-group">
          ${passwordField('password-new','password','Nova senha','password-help','minlength="8"')}
          <p id="password-help" class="meta">Use de 8 a 128 caracteres.</p>
        </div>
        <div class="password-group">
          ${passwordField('password-confirm','confirmation','Confirme a nova senha','password-match','')}
          <p id="password-match" class="status error" role="alert" hidden></p>
        </div>
        <p class="form-error status error" role="alert"></p>
        <button class="primary" type="submit">Salvar e continuar</button>
        <button class="password-exit" type="button">Sair</button>
      </form></section>`;
    const form = $('#new-password');
    const confirmationField = $('#password-confirm');
    const mismatch = $('#password-match');
    form.querySelector('.password-exit').onclick = event => run(event.currentTarget, logout, form.querySelector('.form-error'));
    form.querySelectorAll('.password-field button').forEach(button => {
      const field = document.getElementById(button.getAttribute('aria-controls'));
      const description = field.name === 'password' ? 'nova senha' : 'confirmação da senha';
      button.setAttribute('aria-label', 'Mostrar ' + description);
      button.onclick = () => {
        const reveal = field.type === 'password';
        field.type = reveal ? 'text' : 'password';
        const label = reveal ? 'Ocultar' : 'Mostrar';
        button.querySelector('span').textContent = label;
        button.setAttribute('aria-label', label + ' ' + description);
      };
    });
    form.oninput = () => {
      mismatch.hidden = true;
      mismatch.textContent = '';
      confirmationField.removeAttribute('aria-invalid');
    };
    bind('new-password', async ({password, confirmation}) => {
      if (password !== confirmation) {
        mismatch.hidden = false;
        mismatch.textContent = 'As senhas precisam ser iguais.';
        confirmationField.setAttribute('aria-invalid', 'true');
        confirmationField.focus();
        return;
      }
      await api('change_initial_password', {password});
      active = 'schedule';
      await refresh('Senha atualizada.');
    });
    return;
  }
  const scoped = Boolean(state.profile_permissions);
  const role = scoped ? state.active_profile?.role : user.role;
  const admin = administrators.has(role);
  const canManage = admin || role === 'supervisor' || role === 'leader';
  if (!canManage && active === 'settings') active = 'schedule';
  nav.innerHTML = Object.entries(tabs).filter(([key]) => canManage || key !== 'settings')
    .map(([key,label]) => `<button data-tab="${key}" ${active===key?'aria-current="page"':''}>${label}</button>`).join('');
  mobileNavItems.innerHTML = nav.innerHTML;
  if (active === 'schedule') schedule(admin, canManage && !scoped);
  if (active === 'wall') wall(admin && !scoped);
  if (active === 'settings') settings(admin);
  if (active === 'profile') profileView();
}

function temporaryPasswordField() {
  return `<label>Senha temporária<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
    <div class="actions"><button type="button" data-generate-password>Gerar senha</button>
    <button type="button" data-show-password aria-pressed="false">Mostrar senha</button></div>
    <p class="meta">Defina uma senha ou gere uma aleatória. A troca é obrigatória no próximo acesso.</p>`;
}

function bindTemporaryPassword(form) {
  const field = form.elements.password;
  const show = form.querySelector('[data-show-password]');
  show.onclick = () => {
    const reveal = field.type === 'password';
    field.type = reveal ? 'text' : 'password';
    show.textContent = reveal ? 'Ocultar senha' : 'Mostrar senha';
    show.setAttribute('aria-pressed', String(reveal));
  };
  form.querySelector('[data-generate-password]').onclick = () => {
    field.value = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2,'0')).join('');
  };
}

function showTemporaryPassword(password) {
  const modal = document.createElement('dialog');
  modal.className = 'card panel scroll-dialog';
  modal.setAttribute('aria-labelledby', 'temp-password-title');
  modal.innerHTML = `<h2 id="temp-password-title">Senha temporária</h2>
    <p>Copie a senha agora e compartilhe em particular com a pessoa. Ela será exibida apenas aqui.</p>
    <label>Senha gerada ou definida<input readonly></label>
    <div class="actions"><button type="button" data-copy>Copiar</button><form method="dialog"><button>Concluir</button></form></div>
    <p role="status" class="meta"></p>`;
  const field = modal.querySelector('input');
  field.value = password;
  modal.querySelector('[data-copy]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      modal.querySelector('[role="status"]').textContent = 'Senha copiada.';
    } catch {
      field.select();
      modal.querySelector('[role="status"]').textContent = 'Copie a senha selecionada.';
    }
  };
  modal.addEventListener('close', () => modal.remove(), {once:true});
  document.body.append(modal);
  modal.showModal();
}

function bind(id, fn) {
  const form = document.getElementById(id);
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    run(event.submitter || form.querySelector('button:not([type=button])'), () => fn(data), form.querySelector('.form-error') || form.closest('#person-card')?.querySelector('.form-error'));
  };
}

const assignmentVersion = row => row.assignment_version || row.id;

function eligibleSwapRows() {
  if (state.profile_permissions && !state.profile_permissions.confirm) return [];
  const openRows = new Set(state.requests.filter(request => request.status === 'open').map(request => request.row.id));
  return state.rows.filter(row => !row.cancelled && row.owner === state.user.id &&
    row.date >= state.today && !openRows.has(row.id));
}

function schedule(admin, canManage) {
  const pendingSwapRows = new Map(state.requests.filter(request => request.status === 'open' &&
    request.owner === state.user.id && request.row.date >= state.today).map(request => [request.row.id, request.id]));
  const canImport = state.profile_permissions?.import ?? admin;
  const canConfirm = state.profile_permissions?.confirm ?? true;
  const swapRows = new Set(eligibleSwapRows().map(row => row.id));
  const rows = [...state.rows].sort((a,b) => a.date.localeCompare(b.date));
  const months = [...new Set(rows.map(row => row.date.slice(0,7)))];
  const events = [...new Set(rows.map(row => row.event))];
  screen.innerHTML = hero('Escala da Mídia','Consulte os cultos, turnos e funções por mês.') + `
    <div class="schedule-filters" data-expanded="${scheduleFiltersExpanded}">
    <div id="schedule-filter-panel" class="schedule-filter-panel" ${!desktopNavigation.matches && !scheduleFiltersExpanded ? 'inert' : ''}><div>
    <section id="schedule-filters" class="tools" aria-label="Filtros da escala">
      <label>Buscar<input type="search" id="search" placeholder="Pessoa, função ou culto"></label>
      <label>Mês<select id="month"><option value="">Todos os meses</option>${months.map(m=>`<option value="${m}">${month(m)}</option>`).join('')}</select></label>
      <label>Culto ou turno<select id="event"><option value="">Todos</option>${events.map(e=>`<option>${escape(e)}</option>`).join('')}</select></label>
      ${canImport ? '<button id="open-import" class="primary">Importar escala</button>' : ''}
      <label class="swap-filter"><span class="swap-switch"><input type="checkbox" role="switch" id="mine" aria-controls="calendar"><span class="swap-track" aria-hidden="true"></span></span>Minhas atribuições</label>
      <label class="swap-filter"><span class="swap-switch"><input type="checkbox" role="switch" id="show-past" aria-controls="calendar"><span class="swap-track" aria-hidden="true"></span></span>Reexibir escalas passadas</label>
      <label class="swap-filter"><span class="swap-switch"><input type="checkbox" role="switch" id="show-cancelled-events" aria-controls="calendar"><span class="swap-track" aria-hidden="true"></span></span>Reexibir eventos cancelados</label>
    </section></div></div>
    <button id="schedule-filter-toggle" type="button" aria-controls="schedule-filter-panel" aria-expanded="${scheduleFiltersExpanded}">
      <span>${scheduleFiltersExpanded ? 'Ocultar filtros' : 'Mostrar filtros'}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button></div><div id="direct-reviews"></div><div id="calendar"></div>`;
  const filterToggle = $('#schedule-filter-toggle');
  filterToggle.onclick = () => {
    scheduleFiltersExpanded = !scheduleFiltersExpanded;
    filterToggle.parentElement.dataset.expanded = String(scheduleFiltersExpanded);
    filterToggle.setAttribute('aria-expanded', String(scheduleFiltersExpanded));
    filterToggle.querySelector('span').textContent = scheduleFiltersExpanded ? 'Ocultar filtros' : 'Mostrar filtros';
    $('#schedule-filter-panel').inert = !scheduleFiltersExpanded;
  };
  const reviews = state.direct_reviews || [];
  if (reviews.length) {
    const labels = {pending:'Aguardando aprovação', approved:'Aprovado', rejected:'Recusado', outdated:'Desatualizado'};
    $('#direct-reviews').innerHTML = `<details class="panel card stack" ${reviews.some(item => item.status === 'pending') ? 'open' : ''}>
      <summary><strong>Pedidos de alteração na escala</strong></summary>
      ${[...reviews].reverse().map(item => `<article class="direct-review"><b>${labels[item.status]} · ${escape(item.requested_by)}</b>
        ${item.changes.map(change => `<div>${day(change.date)} · ${escape(change.event)} · ${escape(change.role)}:
          ${escape(change.before)} → ${escape(change.after)}</div>`).join('')}
        ${item.reason ? `<p class="meta">${escape(item.reason)}</p>` : ''}
        ${admin && !state.profile_permissions && item.status === 'pending' && (item.requester !== state.user.id || state.user.role === 'owner') ? `<div class="actions">
          <button class="primary" data-review="approved" data-review-id="${escape(item.id)}">Aprovar</button>
          ${item.requester !== state.user.id ? `<button data-review="rejected" data-review-id="${escape(item.id)}">Recusar</button>` : ''}</div>` : ''}
        <p class="form-error status error" role="alert"></p></article>`).join('')}</details>`;
    $('#direct-reviews').querySelectorAll('[data-review]').forEach(button => {
      button.onclick = () => run(button, async () => {
        const result = await api('review_direct_change', {id:button.dataset.reviewId, decision:button.dataset.review});
        await reloadCalendar(result.status === 'outdated' ? 'Pedido desatualizado. A escala foi preservada.' :
          result.status === 'approved' ? 'Alteração aprovada.' : 'Pedido recusado.');
      }, button.closest('article').querySelector('.form-error'));
    });
  }
  const eventKey = row => JSON.stringify([row.date, row.event]);
  function filter() {
    const search = normalize($('#search').value.trim()).split(/\s+/).filter(Boolean);
    const matchesSearch = row => {
      const text = normalize([row.event, row.role, row.name, day(row.date)].join(' '));
      return search.every(term => text.includes(term));
    };
    const selectedMonth = $('#month').value;
    const event = $('#event').value;
    const showPast = $('#show-past').checked;
    const showCancelledEvents = $('#show-cancelled-events').checked;
    const activeEvents = new Set(rows.filter(row => !row.cancelled).map(eventKey));
    const groups = new Map();
    let hasMatchingPast = false;
    for (const row of rows) {
      if ((selectedMonth && !row.date.startsWith(selectedMonth)) || (event && row.event !== event) ||
        ($('#mine')?.checked && row.owner !== state.user.id)) continue;
      if (row.cancelled && !canManage && row.owner !== state.user.id) continue;
      if (!showPast && row.date < state.today) {
        hasMatchingPast ||= matchesSearch(row);
        continue;
      }
      const key = eventKey(row);
      if (!showCancelledEvents && !activeEvents.has(key)) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const shown = [...groups.values()].filter(group => group.some(matchesSearch));
    $('#calendar').innerHTML = months.map(m => {
      const cards = shown.filter(group => group[0].date.startsWith(m)).map(group => {
        const {date,event} = group[0];
        const cardRows = rows.filter(row => row.date === date && row.event === event);
        const cancelledCount = cardRows.filter(row => row.cancelled).length;
        const activeCount = cardRows.length - cancelledCount;
        const cancelledSummary = canManage && activeCount === 0;
        const visibleRows = cancelledSummary ? cardRows : group.filter(row => !row.cancelled || row.owner === state.user.id);
        const cancelledLabel = `${cancelledCount} ${cancelledCount === 1 ? 'atribuição cancelada' : 'atribuições canceladas'}`;
        return `<article class="card schedule-card ${/^culto/i.test(event)?'special':''}"><header>
          <div><time datetime="${date}">${day(date)}</time><h2>${escape(event)}</h2></div>
          ${canManage && date >= state.today ? `<details class="schedule-actions"><summary aria-label="Opções de ${escape(event)} em ${day(date)}">⋯</summary>
            <div class="schedule-actions-menu">
              ${activeCount ? `<button type="button" data-schedule-action="swap" data-card="${escape(group[0].id)}">Trocar voluntários</button>
              <button type="button" data-schedule-action="replace" data-card="${escape(group[0].id)}">Substituir voluntário</button>
              <button type="button" data-schedule-action="cancel" data-card="${escape(group[0].id)}">Cancelar atividade</button>
              <button type="button" data-schedule-action="cancel-event" data-card="${escape(group[0].id)}">Cancelar evento completo</button>` : ''}
              ${cancelledCount ? `<button type="button" data-schedule-action="restore" data-card="${escape(group[0].id)}">Atividades canceladas (${cancelledCount})</button>` : ''}
            </div></details>` : ''}</header>
          ${cancelledSummary ? `<details class="cancelled-event-summary">
            <summary><span class="pill pill--outdated">Evento cancelado</span>
              <span class="meta">${cancelledLabel} · Ver detalhes</span></summary>` : ''}<ul>
          ${visibleRows.map(row => {
            const mine = row.owner === state.user.id;
            return `<li data-notification-row="${escape(row.id)}"${mine ? ' class="own-assignment"' : ''}><span class="ico" aria-hidden="true">${icons[row.role] || '•'}</span><span>
              <strong>${escape(row.role)}</strong><b class="person-with-avatar line">${avatar(row.owner,row.name)} ${escape(row.name)}</b>
              ${mine ? '<span class="assignment-label">Sua atribuição</span>' : ''}
              <span class="pill ${row.cancelled ? 'pill--outdated' : row.confirmation ? 'pill--approved' : 'pill--open'}">
                ${row.cancelled ? 'Cancelada' : row.confirmation ? 'Confirmado' : 'Pendente'}</span>
              ${pendingSwapRows.has(row.id) ? '<span class="pill pill--open">Pedido de troca pendente</span>' : ''}
              <span class="assignment-actions">
                ${canConfirm && mine && row.date >= state.today && !row.cancelled && !row.confirmation ? `<button class="primary" data-confirm-assignment="${escape(row.id)}">Confirmar Escala</button>` : ''}
                ${canConfirm && pendingSwapRows.has(row.id) ? cancelSwapButton(pendingSwapRows.get(row.id)) : ''}
                ${swapRows.has(row.id) ? `<button type="button" data-request-swap="${escape(row.id)}">Solicitar troca</button>` : ''}
              </span>
            </span></li>`;
          }).join('') || '<li><span></span><span class="meta">Nenhuma atividade ativa neste culto.</span></li>'}</ul>${cancelledSummary ? '</details>' : ''}</article>`;
      });
      return cards.length ? `<h2 class="month">${month(m)}</h2><div class="grid">${cards.join('')}</div>` : '';
    }).join('') || `<p class="card panel meta">${hasMatchingPast
      ? 'Ative “Reexibir escalas passadas” para consultar o histórico.'
      : 'Nenhuma escala encontrada.'}</p>`;
    $('#calendar').querySelectorAll('[data-request-swap]').forEach(button => {
      button.onclick = () => {
        const row = eligibleSwapRows().find(item => item.id === button.dataset.requestSwap);
        if (row) openSwapRequest(row, button);
      };
    });
    $('#calendar').querySelectorAll('[data-confirm-assignment]').forEach(button => {
      button.onclick = () => {
        const row = rows.find(item => item.id === button.dataset.confirmAssignment);
        run(button, async () => {
          await api('confirm_assignment', {id:row.id, version:assignmentVersion(row)});
          await reloadCalendar('Escala confirmada.');
        });
      };
    });
    $('#calendar').querySelectorAll('[data-schedule-action]').forEach(button => {
      button.onclick = () => {
        const menu = button.closest('details');
        menu.open = false;
        const row = rows.find(item => item.id === button.dataset.card);
        const action = button.dataset.scheduleAction;
        const opener = menu.querySelector('summary');
        if (action === 'cancel-event') openEventCancellation(row, opener);
        else if (action === 'cancel' || action === 'restore') openActivityStatus(row, action === 'restore', opener);
        else openAssignmentEditor(row, action === 'swap', opener);
      };
    });
  }

  async function reloadCalendar(message) {
    const filters = {search:$('#search').value, month:$('#month').value, event:$('#event').value,
      mine:$('#mine').checked, showPast:$('#show-past').checked, showCancelledEvents:$('#show-cancelled-events').checked};
    await refresh(message);
    for (const key of ['search', 'month', 'event']) $('#' + key).value = filters[key];
    $('#mine').checked = filters.mine;
    $('#show-past').checked = filters.showPast;
    $('#show-cancelled-events').checked = filters.showCancelledEvents;
    $('#search').dispatchEvent(new Event('input'));
  }

  function openSwapRequest(row, opener) {
    const panel = document.createElement('dialog');
    panel.className = 'assignment-dialog scroll-dialog swap-request-dialog';
    panel.setAttribute('aria-labelledby', 'swap-request-title');
    panel.innerHTML = `<h2 id="swap-request-title">Solicitar troca</h2>
      <form id="schedule-swap-request">
        <div class="dialog-scroll-body">
          <p class="meta">${escape(row.event)} · ${day(row.date)} · ${escape(row.role)}</p>
          <label>Motivo da solicitação (opcional)
            <textarea name="reason" rows="3" maxlength="280" placeholder="Informe o motivo da troca"></textarea>
          </label>
          <p class="meta">A escala só muda após a aprovação de uma conta autorizada.</p>
          <p class="form-error status error" role="alert"></p>
        </div>
        <footer class="actions">
          <button type="button" autofocus>Cancelar</button>
          <button type="submit" class="primary">Solicitar troca</button>
        </footer>
      </form>`;
    document.body.append(panel);
    const form = panel.querySelector('form');
    const cancel = form.querySelector('[type="button"]');
    const submit = form.querySelector('[type="submit"]');
    const reason = form.elements.reason;
    cancel.onclick = () => panel.close();
    panel.addEventListener('cancel', event => {
      if (submit.disabled) event.preventDefault();
    });
    panel.addEventListener('close', () => {
      panel.remove();
      opener.focus({preventScroll:true});
    }, {once:true});
    bind(form.id, async ({reason: details}) => {
      cancel.disabled = true;
      reason.readOnly = true;
      submit.textContent = 'Enviando…';
      try {
        await api('request', {id:row.id, reason:details});
        panel.close();
        // Keep the request unavailable locally even if reloading the calendar fails.
        opener.hidden = true;
        await reloadCalendar();
        showToast('Pedido aberto no mural.');
      } finally {
        reason.readOnly = false;
        cancel.disabled = false;
        submit.textContent = 'Solicitar troca';
      }
    });
    openScrollableDialog(panel);
  }

  function openAssignmentEditor(cardRow, isSwap, opener) {
    const panel = document.createElement('dialog');
    panel.className = 'assignment-dialog';
    panel.setAttribute('aria-labelledby', 'assignment-dialog-title');
    const accounts = new Map(state.assignment_accounts.map(account => [account.id, account]));
    const qualified = (id, role) => accounts.get(id)?.skills.some(skill => normalize(skill) === normalize(role));
    const slotLabel = row => `${day(row.date)} · ${escape(row.event)} · ${escape(row.role)}`;
    const option = (id, label) => `<option value="${escape(id)}">${label}</option>`;
    const sources = rows.filter(row => !row.cancelled && row.date === cardRow.date && row.event === cardRow.event &&
      (!isSwap || accounts.has(row.owner)));
    const options = sources.map(row => option(row.id, `${escape(row.name)} · ${escape(row.role)}`)).join('');
    panel.innerHTML = `<h2 id="assignment-dialog-title">${isSwap ? 'Trocar voluntários' : 'Substituir voluntário'}</h2>
      <p class="meta">${day(cardRow.date)} · ${escape(cardRow.event)}</p>
      <form id="assignment-edit-form">
        <label>Atribuição de origem<select name="source" required>${options}</select></label>
        <label>${isSwap ? 'Atribuição para trocar' : 'Pessoa que vai assumir'}<select name="target" required></select></label>
        <p class="meta assignment-empty" role="status" hidden></p>
        <div class="assignment-review" aria-live="polite" hidden></div>
        <p class="form-error status error" role="alert"></p>
        <div class="actions"><button type="button" class="cancel-assignment-edit">Cancelar</button>
          <button class="primary" disabled>${isSwap ? 'Confirmar troca' : 'Confirmar substituição'}</button></div>
      </form>`;
    screen.append(panel);
    const sourceField = panel.querySelector('[name="source"]');
    const targetField = panel.querySelector('[name="target"]');
    const submit = panel.querySelector('.primary');
    const review = panel.querySelector('.assignment-review');
    const empty = panel.querySelector('.assignment-empty');
    let candidates = new Map();

    function updatePreview() {
      const row = sources.find(item => item.id === sourceField.value);
      const target = candidates.get(targetField.value);
      submit.disabled = !target;
      const involvesMe = row?.owner === state.user.id || (isSwap ? target?.owner : target?.id) === state.user.id;
      submit.textContent = involvesMe ? 'Enviar para aprovação' : isSwap ? 'Confirmar troca' : 'Confirmar substituição';
      review.hidden = !target;
      if (!target) return;
      const changes = isSwap ? [[row,target.name],[target,row.name]] : [[row,target.name]];
      review.innerHTML = changes.map(([slot, name]) => `<div><span class="meta">${slotLabel(slot)}</span>
        <p>${escape(slot.name)} → <strong>${escape(name)}</strong></p></div>`).join('') +
        `<p class="meta">${isSwap ? 'As duas atribuições ficam pendentes de confirmação.' : 'A atribuição fica pendente de confirmação.'}</p>${involvesMe
          ? '<p class="meta">Como sua conta participa, a escala só muda após a aprovação.</p>' : ''}`;
    }

    function updateCandidates() {
      const row = sources.find(item => item.id === sourceField.value);
      const available = !row ? [] : isSwap ? rows.filter(item => !item.cancelled && item.date >= state.today && item.owner !== row.owner &&
        qualified(item.owner, row.role) && qualified(row.owner, item.role)) :
        state.assignment_accounts.filter(account => account.id !== row.owner && qualified(account.id, row.role));
      candidates = new Map(available.map(item => [item.id,item]));
      targetField.innerHTML = option('', 'Selecione') + available.map(item =>
        option(item.id, isSwap ? `${slotLabel(item)} · ${escape(item.name)}` : escape(item.name))).join('');
      targetField.disabled = !available.length;
      empty.hidden = !!available.length;
      empty.textContent = isSwap ? 'Nenhuma atribuição do dia ou futura é compatível. Cada pessoa precisa ter a habilidade da função que vai assumir, inclusive você se estiver na troca.' :
        'Nenhum voluntário ativo tem a habilidade exigida.';
      updatePreview();
    }

    sourceField.onchange = updateCandidates;
    targetField.onchange = updatePreview;
    panel.querySelector('.cancel-assignment-edit').onclick = () => panel.close();
    panel.onclose = () => {
      panel.remove();
      if (opener.isConnected) opener.focus();
    };
    bind('assignment-edit-form', async ({source, target}) => {
      const row = sources.find(item => item.id === source);
      const selected = candidates.get(target);
      if (!row || !selected) return;
      const result = await api('edit_assignment', {id:row.id, version:assignmentVersion(row),
        ...(isSwap ? {swap_id:selected.id, swap_version:assignmentVersion(selected)} : {account_id:selected.id})});
      panel.close();
      await reloadCalendar(result.pending ? 'Pedido enviado. Veja a decisão em Pedidos de alteração na escala.' : isSwap ? 'Troca concluída. As duas atribuições aguardam confirmação.' : 'Voluntário substituído.');
    });
    updateCandidates();
    panel.showModal();
  }
  function openEventCancellation(cardRow, opener) {
    const assignments = rows.filter(row => row.date === cardRow.date &&
      row.event === cardRow.event && !row.cancelled);
    const versions = Object.fromEntries(assignments.map(row => [row.id, assignmentVersion(row)]));
    const dialog = document.createElement('dialog');
    dialog.className = 'assignment-dialog';
    dialog.setAttribute('aria-labelledby', 'cancel-event-title');
    dialog.innerHTML = `<form id="cancel-event">
      <h2 id="cancel-event-title">Cancelar evento completo</h2>
      <p><strong>${escape(cardRow.event)}</strong> · ${day(cardRow.date)}</p>
      <p>O Scalify vai cancelar todas as atribuições ativas deste evento.</p>
      <ul>${assignments.map(row => `<li><span aria-hidden="true">•</span><span>${escape(row.role)} · ${escape(row.name)}</span></li>`).join('')}</ul>
      <div class="actions"><button type="button" data-back autofocus>Voltar</button>
        <button type="submit" class="activity-destructive">Cancelar evento</button></div>
      <p class="form-error status error" role="alert"></p>
    </form>`;
    dialog.addEventListener('close', () => { dialog.remove(); opener?.focus(); }, {once:true});
    dialog.querySelector('[data-back]').onclick = () => dialog.close();
    document.body.append(dialog);
    bind('cancel-event', async () => {
      const {cancelled} = await api('cancel_event', {id:cardRow.id, versions});
      dialog.close();
      await reloadCalendar('Evento cancelado. Total de atribuições canceladas: ' + cancelled + '.');
    });
    openScrollableDialog(dialog);
  }

  function openActivityStatus(cardRow, restore, opener) {
    const activities = rows.filter(row => row.date === cardRow.date && row.event === cardRow.event &&
      Boolean(row.cancelled) === restore);
    const panel = document.createElement('dialog');
    panel.className = 'assignment-dialog';
    panel.setAttribute('aria-labelledby', 'activity-dialog-title');
    panel.innerHTML = `<h2 id="activity-dialog-title">${restore ? 'Atividades canceladas' : 'Cancelar atividade'}</h2>
      <p class="meta">${day(cardRow.date)} · ${escape(cardRow.event)}</p>
      <form id="activity-status-form">
        <label>Atividade<select name="activity" required><option value="">Selecione uma atividade</option>
          ${activities.map(row => `<option value="${escape(row.id)}">${escape(row.role)} · ${escape(row.name)}${restore ? ' · Cancelada' : ''}</option>`).join('')}
        </select></label>
        <div class="assignment-review" aria-live="polite" hidden></div>
        <p class="form-error status error" role="alert"></p>
        <div class="actions"><button type="button" class="cancel-assignment-edit">Voltar</button>
          <button class="primary${restore ? '' : ' activity-destructive'}" disabled>
            ${restore ? 'Reativar atividade' : 'Confirmar cancelamento'}
          </button></div>
      </form>`;
    screen.append(panel);
    const field = panel.querySelector('select');
    const submit = panel.querySelector('.primary');
    const review = panel.querySelector('.assignment-review');
    field.onchange = () => {
      const row = activities.find(item => item.id === field.value);
      submit.disabled = !row;
      review.hidden = !row;
      if (row) review.innerHTML = `<p><strong>${escape(row.role)} · ${escape(row.name)}</strong><br>
        ${restore ? 'A atribuição voltará como Pendente.' :
          'A atribuição sairá da escala ativa. Pedidos de troca em aberto serão encerrados.'}</p>`;
    };
    panel.querySelector('.cancel-assignment-edit').onclick = () => panel.close();
    panel.onclose = () => {
      panel.remove();
      if (opener.isConnected) opener.focus();
    };
    bind('activity-status-form', async ({activity}) => {
      const row = activities.find(item => item.id === activity);
      if (!row) return;
      await api(restore ? 'restore_assignment' : 'cancel_assignment', {id:row.id, version:assignmentVersion(row)});
      panel.close();
      await reloadCalendar(restore ? 'Atividade ' + row.role + ' reativada. Confirmação pendente.' :
        'Atividade ' + row.role + ' cancelada.');
    });
    panel.showModal();
  }

  for (const field of document.querySelectorAll('.tools input,.tools select')) field.oninput = filter;
  if (canImport) $('#open-import').onclick = importView;
  filter();
}

function importView() {
  screen.innerHTML = hero('Importar escala','Cole a escala recebida ou selecione um arquivo Excel ou TXT.') + `
    <section class="card panel"><form id="import">
    <label>Texto da escala<textarea rows="6" name="text" placeholder="Data;Turno;Função;Voluntário&#10;03/12/2026;Quinta Noite;Foto;Cassia Angela"></textarea></label>
    <label>Arquivo Excel ou TXT<input name="attachment" type="file" accept=".xlsx,.xls,.txt"></label>
    <label id="sheet-label" hidden>Aba do Excel<select name="sheet"></select></label>
    <p class="meta">Use as colunas Data, Turno, Função e Voluntário. A coluna Subdepartamento também é aceita como função.</p>
    <div class="actions"><button class="primary">Gerar prévia</button><button type="button" id="back">Voltar</button></div></form></section><div id="preview"></div>`;
  $('#back').onclick = () => render();
  const form = $('#import');
  form.oninput = event => {
    $('#preview').replaceChildren();
    if (event.target.name === 'attachment') {
      $('#sheet-label').hidden = true;
      form.sheet.replaceChildren();
    }
  };
  bind('import', async ({text,attachment,sheet}) => {
    $('#preview').replaceChildren();
    if (attachment.size > 5_000_000) throw new Error('Selecione um arquivo de até 5 MB.');
    const data = {text};
    if (attachment.size) {
      data.filename = attachment.name;
      data.sheet = sheet || null;
      data.file = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(new Error('Não foi possível abrir o arquivo.'));
        reader.readAsDataURL(attachment);
      });
    }
    const result = await api('preview', data);
    if (result.sheets) {
      form.sheet.replaceChildren(...result.sheets.map(name => new Option(name,name)));
      $('#sheet-label').hidden = false;
      notice('Selecione a aba e gere a prévia.');
      return;
    }
    const counts = result.rows.reduce((all, row) => {
      all[row.kind]++;
      return all;
    }, {new:0, same:0, past:0, conflict:0});
    const sections = [
      ['conflict', 'Divergências'], ['new', 'Novas atribuições'],
      ['same', 'Publicadas e preservadas'], ['past', 'Datas passadas ignoradas'],
      ['missing', 'Ausentes do arquivo · mantidas na escala']
    ];
    const entries = result.rows.map((row,index) => ({...row,index})).concat(
      (result.missing || []).map(row => ({...row, kind:'missing', current:row.name})));
    const sectionHtml = sections.map(([kind,title]) => {
      const rows = entries.filter(row => row.kind === kind).sort((a,b) => a.date.localeCompare(b.date));
      if (!rows.length) return '';
      const table = `<div class="table" tabindex="0"><table><thead><tr><th>Atribuição</th>
        <th>Publicado</th><th>Importado</th>${kind === 'conflict' ? '<th>Ação</th>' : ''}
        </tr></thead><tbody>
        ${rows.map(row => `<tr><td><strong>${day(row.date)}</strong><br>${escape(row.event)} · ${escape(row.role)}</td>
          <td>${row.targets ? row.targets.map(target => escape(target.name) +
            (target.cancelled ? ' (Cancelada)' : target.confirmed ? ' (Confirmado)' : ' (Pendente)')).join('<br>') :
            row.current ? escape(row.current) + (row.cancelled ? ' (Cancelada)' : '') : '—'}</td>
          <td>${kind === 'missing' ? '—' : escape(row.name)}</td>
          ${kind === 'conflict' ? `<td><select data-import-index="${row.index}" aria-label="Ação para ${escape(row.name)}, ${day(row.date)}, ${escape(row.role)}">
            <option value="keep">Manter publicado</option><option value="add">Adicionar atribuição</option>
            ${row.targets.map(target => `<option value="${escape(target.id)}">Substituir ${escape(target.name)}${target.cancelled ? ' (Cancelada)' : ''}</option>`).join('')}
          </select></td>` : ''}</tr>`).join('')}
        </tbody></table></div>`;
      return `<details ${kind === 'conflict' || kind === 'new' ? 'open' : ''}>
        <summary><strong>${title} (${rows.length})</strong></summary>${table}</details>`;
    }).join('');
    $('#preview').innerHTML = `<section class="card panel stack">
      <h2>Prévia da publicação</h2>
      <p>${counts.new} novas · ${counts.conflict} divergências · ${counts.same} preservadas · ${counts.past} datas passadas ignoradas · ${result.missing?.length || 0} ausentes mantidas</p>
      ${sectionHtml}
      ${result.pending?.length ? `<h3>Possíveis vínculos pendentes</h3><ul>${result.pending.map(person =>
        `<li><span></span><span><b>${escape(person.name)}</b><span class="meta">${person.suggestions.length ?
          'Possível correspondência: ' + escape(person.suggestions.join(', ')) : 'Sem conta vinculada'}</span></span></li>`).join('')}</ul>
        <p class="meta">Após publicar, resolva os vínculos em Configurações → Pessoas.</p>` : ''}
      <div id="import-confirmation" hidden>
        <p id="import-impact" role="status"></p>
        <label><span><input type="checkbox" id="accept-import-changes"> Confirmo as mudanças selecionadas na escala publicada.</span></label>
      </div>
      <p class="form-error status error" id="publish-error" role="alert"></p>
      <div><button class="primary" id="publish">Publicar escala</button></div></section>`;
    const selectors = [...$('#preview').querySelectorAll('[data-import-index]')];
    const confirmation = $('#import-confirmation');
    const checkbox = $('#accept-import-changes');
    const publish = $('#publish');
    const selections = () => Object.fromEntries(selectors.map(select => [select.dataset.importIndex, select.value]));
    function updatePublication() {
      const chosen = Object.values(selections()).filter(value => value !== 'keep');
      const added = chosen.filter(value => value === 'add').length;
      const replaced = chosen.length - added;
      confirmation.hidden = !chosen.length;
      $('#import-impact').textContent = `Nas funções já publicadas: ${added} novas atribuições e ${replaced} substituições.`;
      publish.disabled = chosen.length ? !checkbox.checked : !counts.new;
    }
    selectors.forEach(select => { select.onchange = () => { checkbox.checked = false; updatePublication(); }; });
    checkbox.onchange = updatePublication;
    updatePublication();
    publish.onclick = event => run(event.currentTarget, async () => {
      const applied = await api('publish', {id:result.id, decisions:selections(), confirmed:checkbox.checked});
      await refresh(`Escala publicada. ${applied.added} adicionadas e ${applied.replaced} substituídas.`);
    }, $('#publish-error'));
    $('#preview').scrollIntoView({block:'start'});
  });
}

function cancelSwapButton(id) {
  return `<button type="button" data-action="cancel_swap_request" data-id="${escape(id)}">Cancelar pedido</button>`;
}

function wall(admin) {
  const own = eligibleSwapRows();
  const skills = new Set((state.user.skills || []).map(normalize));
  const qualifiedFor = role => skills.has(normalize(role));
  const status = {open:'Aberto', approved:'Aprovado', rejected:'Recusado', outdated:'Atribuição substituída', cancelled:'Atividade cancelada'};
  screen.innerHTML = hero('Mural de trocas','Acompanhe os pedidos e as ofertas de cobertura.') +
    (own.length ? `<section class="card panel stack"><h2>Pedir troca</h2>
    <form id="request"><label>Minha atribuição<select name="id" required><option value="">Selecione</option>
    ${own.map(row=>`<option value="${row.id}">${day(row.date)} · ${escape(row.event)} · ${escape(row.role)}</option>`).join('')}</select></label>
    <label>Observação (opcional)<textarea name="reason" rows="2" maxlength="280"></textarea></label>
    <div><button class="primary">Abrir pedido</button></div></form></section>` :
      '<p class="swap-unavailable meta">Você não tem atribuições disponíveis para pedir troca.</p>') +
    `<label class="card panel swap-filter">
      <span class="swap-switch"><input type="checkbox" role="switch" id="compatible-only"
        aria-controls="swap-requests" ${compatibleOnly?'checked':''}><span class="swap-track" aria-hidden="true"></span></span>
      <span>Apenas pedidos compatíveis com minhas habilidades</span>
    </label>` +
    '<div id="swap-requests" aria-live="polite"></div>';

  function renderRequests() {
    const filtered = compatibleOnly;
    const requests = filtered
      ? state.requests.filter(request => qualifiedFor(request.row.role))
      : state.requests;
    const cards = requests.map(request => {
      const row = request.row;
      const expired = request.status === 'open' && row.date < state.today;
      const open = request.status === 'open' && !expired;
      const offered = request.offers.some(offer=>offer.id===state.user.id);
      const other = open && request.owner!==state.user.id && !offered;
      const qualified = qualifiedFor(row.role);
      const waiting = open && request.offers.length > 0;
      const canOffer = other && qualified && !waiting && (state.profile_permissions?.confirm ?? true);
      const canModerate = admin && request.owner !== state.user.id && !offered;
      const requester = state.users.find(account => account.id === request.owner && account.active);
      const canDecideOffer = offer => canModerate ||
        (admin && administrators.has(requester?.role) && offer.id === state.user.id);
      return `<article class="card panel stack swap-card" data-notification-swap="${escape(request.id)}"><span class="pill pill--${escape(request.status)}">${expired ? 'Encerrado por data' : waiting ? 'Aguardando aprovação' : request.cancelled_by_requester ? 'Cancelado pelo solicitante' : status[request.status]}</span>
        <h2>${day(row.date)} · ${escape(row.event)}</h2>
        <div class="person-with-avatar line">${avatar(request.owner,row.name)} ${icons[row.role]||''} ${escape(row.role)} · ${escape(row.name)}</div>
        ${request.reason?`<div class="meta line">${escape(request.reason)}</div>`:''}
        ${request.approved?`<div class="own line">Assumiu: ${avatar(request.approved_id,request.approved)} ${escape(request.approved)} · Aprovação: ${escape(request.approved_by)}${Number.isFinite(request.approved_at) ? ` · ${notificationTime(request.approved_at, '')}` : ''}</div>`:''}
        ${open?request.offers.map(offer=>`<div class="offer"><span class="line">${escape(offer.name)} · Oferta pendente</span>
          ${(state.profile_permissions ? offer.can_approve : (admin && state.user.role === 'owner') || canDecideOffer(offer)) ? `<button class="primary" data-action="approve" data-id="${request.id}" data-offer="${offer.id}">Aprovar</button>` : ''}
          ${canDecideOffer(offer) ? `<button data-action="reject_offer" data-id="${request.id}" data-offer="${offer.id}">Recusar oferta</button>` : ''}</div>`).join(''):''}
        <div class="actions">${canOffer?`<button class="primary" data-action="offer" data-id="${request.id}">Oferecer-me</button>`:''}
        ${offered && open ? '<span class="own">Oferta enviada · aguardando aprovação</span>' : ''}
        ${other&&!qualified&&!waiting?`<span class="meta">Para assumir, você precisa da habilidade ${escape(row.role)}.</span>`:''}
        ${open && request.owner === state.user.id && (state.profile_permissions?.confirm ?? true) ? cancelSwapButton(request.id) : ''}
        ${open&&canModerate?`<button data-action="reject" data-id="${request.id}">Recusar pedido</button>`:''}</div></article>`;
    }).join('');
    $('#swap-requests').innerHTML = cards ? `<div class="grid">${cards}</div>` : `<p class="card panel meta">${filtered
      ? 'Nenhum pedido compatível com suas habilidades cadastradas.'
      : 'Ainda não há pedidos no mural.'}</p>`;
  }

  renderRequests();
  $('#compatible-only').onchange = event => {
    compatibleOnly = event.currentTarget.checked;
    renderRequests();
  };
  if ($('#request')) bind('request', async data => { await api('request', data); await refresh('Pedido aberto no mural.'); });
}

function settings(admin) {
  const owner = admin && state.user.role === 'owner';
  const eligible = state.users.filter(u => u.id !== state.user.id && u.active);
  const roleOptions = (roles, selected) => roles.map(role =>
    `<option value="${role}" ${role===selected?'selected':''}>${roleNames[role]}</option>`).join('');
  const heading = hero('Pessoas','Configurações da equipe') +
    (state.can_bootstrap_owner ? '<section class="card panel stack"><h2>Titularidade</h2><p>Inicialize o Owner com a sua conta administrativa. Depois, você pode transferir a titularidade para a conta vinculada à escala.</p><div><button data-action="bootstrap_owner">Inicializar Owner</button></div></section>' : '') +
    (owner && eligible.length ? `<section class="card panel stack"><h2>Titularidade</h2>
     <form id="transfer-owner"><label>Conta ativa<select name="id" required><option value="">Selecione</option>
     ${eligible.map(u => `<option value="${u.id}">${escape(u.name)} · ${escape(u.login)}</option>`).join('')}</select></label>
     <div><button>Transferir titularidade</button></div><p class="form-error status error" role="alert"></p></form></section>` : '') 
  const collator = new Intl.Collator('pt-BR', {sensitivity:'base', numeric:true});
  const people = [...state.users, ...(state.pending_people || [])].sort((a,b) =>
    collator.compare(a.name,b.name) || collator.compare(a.login || '',b.login || ''));
  const pageSize = 10;
  let peoplePage = 1;
  const isPending = person => !person.login;
  const accessStatus = person => isPending(person) ? 'Sem acesso' : person.active ? 'Ativo' : 'Inativo';
  const allowEdit = person => isPending(person) || owner || person.id === state.user.id ||
    (admin ? teamRoles.has(person.role) : person.role === 'volunteer');
  const roleChoices = owner ? ['volunteer','supervisor','admin'] : ['volunteer','supervisor'];
  const manageCatalogue = state.active_profile?.role === 'leader';
  screen.innerHTML = heading + (manageCatalogue ? `<section class="card panel stack">
    <h2>Catálogo de habilidades</h2>
    <form id="skill-catalogue">
      <label>Ação<select name="operation">
        <option value="create">Criar</option><option value="rename">Renomear</option><option value="delete">Excluir</option>
      </select></label>
      <label>Habilidade atual<select name="previous"><option value="">Selecione</option>
        ${state.skills.map(skill => `<option>${escape(skill)}</option>`).join('')}
      </select></label>
      <label>Nome<input name="name" maxlength="100"></label>
      <div><button class="primary">Salvar</button></div><p class="form-error status error" role="alert"></p>
    </form></section>` : '') + `
    <section class="card panel stack"><h2>Equipe</h2>
      <div class="tools">
        <label>Buscar pessoa<input type="search" id="person-search"></label>
        <label>Situação do acesso<select id="person-status"><option value="">Todas</option><option>Sem acesso</option><option>Ativo</option><option>Inativo</option></select></label>
        <label>Habilidade<select id="person-skill"><option value="">Todas</option>${state.skills.map(skill => `<option>${escape(skill)}</option>`).join('')}</select></label>
      </div>
      ${admin ? '<div><button id="add-account">Criar conta avulsa</button></div>' : ''}
      <div id="people-list"></div><div id="people-pages"></div>
    </section>
    <section class="card panel stack" id="person-card" hidden></section>
    ${admin ? '<section class="card panel stack"><h2>Vínculos de importação</h2><div id="import-links"></div></section>' : ''}`;

  function listPeople() {
    const search = normalize($('#person-search').value.trim());
    const status = $('#person-status').value;
    const skill = $('#person-skill').value;
    const filtered = people.filter(person => normalize(person.name).includes(search) &&
      (!status || accessStatus(person) === status) && (!skill || (person.skills || []).includes(skill)));
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    peoplePage = Math.min(peoplePage, totalPages);
    const start = (peoplePage - 1) * pageSize;
    $('#people-list').innerHTML = filtered.slice(start, start + pageSize).map(person => `<div class="offer">
      <div><b>${escape(person.name)}</b><div class="meta">${accessStatus(person)}
      ${isPending(person) ? ' · Vínculo pendente' + (person.reviewed ? '' : ' · Cadastro a completar') +
        (person.requested ? ' · Acesso solicitado' : '') : ' · ' + roleNames[person.role]}</div></div>
      <button type="button" data-person="${escape(person.id)}">Abrir ficha</button>
    </div>`).join('') || '<p class="meta">Nenhuma pessoa encontrada.</p>';
    const pagination = $('#people-pages');
    pagination.innerHTML = totalPages > 1 ? `<div class="actions" role="group" aria-label="Paginação de pessoas">
      <button type="button" data-page-step="-1" ${peoplePage === 1 ? 'disabled' : ''}>Anterior</button>
      <span class="meta" role="status">Página ${peoplePage} de ${totalPages} · ${filtered.length} pessoas</span>
      <button type="button" data-page-step="1" ${peoplePage === totalPages ? 'disabled' : ''}>Próxima</button>
    </div>` : '';
    pagination.querySelectorAll('[data-page-step]').forEach(button => {
      button.onclick = () => {
        const step = Number(button.dataset.pageStep);
        peoplePage += step;
        listPeople();
        (pagination.querySelector(`[data-page-step="${step}"]:not(:disabled)`) ||
          pagination.querySelector('[data-page-step]:not(:disabled)'))?.focus();
      };
    });
    $('#people-list').querySelectorAll('[data-person]').forEach(button => {
      button.onclick = () => showPerson(button.dataset.person, 'Dados', true);
    });
  }

  function accountForm(person) {
    const card = $('#person-card');
    card.hidden = false;
    card.innerHTML = `<h2>${person ? 'Criar acesso para ' + escape(person.name) : 'Criar conta'}</h2>
      <form id="account">
      <label>Nome conforme a escala<input name="name" maxlength="120" required ${person ? 'readonly value="' + escape(person.name) + '"' : ''}></label>
      <label>Usuário<input name="login" maxlength="100" required></label>
      ${temporaryPasswordField()}
      <label>Perfil<select name="role">${roleOptions(roleChoices, 'volunteer')}</select></label>
      <div class="actions"><button class="primary">Criar acesso</button><button type="button" id="cancel-account">Cancelar</button></div>
      <p class="form-error status error" role="alert"></p></form>`;
    $('#cancel-account').onclick = () => person ? showPerson(person.id, 'Acesso', true) : card.hidden = true;
    bindTemporaryPassword($('#account'));
    bind('account', async data => {
      if (person) data.person_id = person.id;
      await api('account', data);
      peopleSelection = '';
      await refresh();
      showTemporaryPassword(data.password);
    });
    card.querySelector('input:not([readonly])').focus();
  }

  function showPerson(id, tab, moveFocus = false) {
    const person = people.find(person => person.id === id);
    if (!person) return;
    peopleSelection = id;
    const pending = isPending(person);
    const editable = allowEdit(person);
    const card = $('#person-card');
    card.hidden = false;
    card.innerHTML = `<h2 tabindex="-1">${escape(person.name)}</h2><div class="actions" aria-label="Seções da ficha">
      ${['Dados','Habilidades','Acesso'].map(section => `<button type="button" data-section="${section}" ${tab===section?'aria-current="true"':''}>${section}</button>`).join('')}
      </div><div id="person-section"></div><p class="form-error status error" role="alert"></p>`;
    card.querySelectorAll('[data-section]').forEach(button => {
      button.onclick = () => {
        showPerson(id, button.dataset.section);
        card.querySelector('[aria-current]').focus();
      };
    });
    const section = $('#person-section');
    if (tab === 'Dados') {
      section.innerHTML = `<form id="person-edit"><label>E-mail de contato<input name="email" type="email" maxlength="254" value="${escape(person.email || '')}" ${editable?'':'readonly'}></label>
        ${pending ? `<label class="check"><input name="reviewed" type="checkbox" ${person.reviewed?'checked':''}>Cadastro revisado</label>` : ''}
        ${editable ? '<div><button class="primary">Salvar dados</button></div>' : ''}</form>`;
      if (editable) bind('person-edit', async data => {
        const payload = {email:data.email, reviewed:Boolean(data.reviewed)};
        await api(pending ? 'pending_details' : 'person_details', {...payload,id,person_id:id});
        Object.assign(person,payload);
        listPeople();
        showToast('Dados salvos', person.name);
      });
    } else if (tab === 'Habilidades') {
      const canEditSkills = state.profile_permissions ? Boolean(person.can_edit_skills) : editable;
      section.innerHTML = `<form id="person-edit"><div class="stack">${state.skills.map(skill =>
        `<label class="check"><input name="skills" type="checkbox" value="${escape(skill)}"
         ${(person.skills || []).includes(skill)?'checked':''} ${canEditSkills?'':'disabled'}> ${escape(skill)}</label>`).join('')}</div>
        ${editable ? '<div><button class="primary">Salvar habilidades</button></div>' : ''}</form>`;
      if (canEditSkills) bind('person-edit', async () => {
        const skills = new FormData($('#person-edit')).getAll('skills');
        await api(pending ? 'pending_details' : 'skills',
          {id,person_id:id,skills});
        person.skills = skills;
        listPeople();
        showToast('Habilidades salvas', person.name);
      });
    } else if (pending) {
      section.innerHTML = `<p>Sem acesso · Vínculo pendente</p>${admin ? `
        <form id="associate-person"><label>Associar a usuário existente<select name="id" required><option value="">Selecione uma conta ativa</option>
        ${state.users.filter(user => user.active).map(user => `<option value="${escape(user.id)}">${escape(user.name)} · @${escape(user.login)}</option>`).join('')}</select></label>
        <div class="actions"><button class="primary">Confirmar associação</button><button type="button" id="create-for-person">Criar novo acesso</button></div></form>` :
        `<button id="request-access" ${person.requested?'disabled':''}>${person.requested?'Acesso solicitado':'Solicitar acesso ao Admin'}</button>`}`;
      if (admin) {
        bind('associate-person', async data => {
          await api('associate_person', {person_id:id,id:data.id});
          peopleSelection = '';
          await refresh('Atribuições vinculadas à conta existente.');
        });
        $('#create-for-person').onclick = () => accountForm(person);
      } else {
        $('#request-access').onclick = event => run(event.currentTarget, async () => {
          await api('request_access', {person_id:id});
          person.requested = true;
          listPeople();
          showPerson(id, 'Acesso');
          showToast('Acesso solicitado', person.name);
        }, card.querySelector('.form-error'));
      }
    } else {
      const canManageAccess = admin && id !== state.user.id && person.role !== 'owner' &&
        (owner || teamRoles.has(person.role));
      section.innerHTML = `<p>@${escape(person.login)} · ${roleNames[person.role]} · ${accessStatus(person)}</p>
        ${person.must_change_password ? '<p class="meta">Aguardando troca de senha</p>' : ''}
        ${canManageAccess ? `<div class="actions"><button type="button" id="edit-account-login">Editar login</button>
          <button type="button" id="reset-account-password">Redefinir senha</button></div><div id="edit-access"></div>` : ''}
        ${admin && id!==state.user.id && person.role!=='owner' && (owner || teamRoles.has(person.role)) ?
          `<button data-action="toggle" data-id="${escape(id)}">${person.active?'Desativar':'Ativar'} acesso</button>` : ''}
        ${owner && id!==state.user.id && person.role!=='owner' ? `<form id="role-form"><label>Perfil<select name="role">
        ${roleOptions(roleChoices,person.role)}</select></label><div><button>Salvar perfil</button></div></form>` : ''}`;
      if (canManageAccess) {
        $('#edit-account-login').onclick = () => {
          $('#edit-access').innerHTML = `<form id="login-edit">
            <label>Novo usuário<input name="login" maxlength="100" value="${escape(person.login)}" required></label>
            <p class="meta">O novo usuário será usado no próximo acesso.</p>
            <button class="primary">Salvar login</button><p class="form-error status error" role="alert"></p></form>`;
          bind('login-edit', async ({login}) => {
            const result = await api('edit_account_login', {id,login});
            person.login = result.login;
            listPeople();
            showPerson(id, 'Acesso', true);
            showToast('Login atualizado', '@' + result.login);
          });
          $('#login-edit').elements.login.focus();
        };
        $('#reset-account-password').onclick = () => {
          $('#edit-access').innerHTML = `<form id="password-reset">
            ${temporaryPasswordField()}
            <p class="meta">Ao salvar, as sessões desta pessoa serão encerradas.</p>
            <button class="primary">Salvar senha temporária</button><p class="form-error status error" role="alert"></p></form>`;
          bindTemporaryPassword($('#password-reset'));
          bind('password-reset', async ({password}) => {
            await api('reset_account_password', {id,password});
            person.must_change_password = true;
            showPerson(id, 'Acesso', true);
            showTemporaryPassword(password);
          });
          $('#password-reset').elements.password.focus();
        };
      }
      if ($('#role-form')) bind('role-form', async data => {
        await api('account_role', {id,role:data.role});
        await refresh('Perfil atualizado.');
      });
    }
    if (moveFocus) card.querySelector('h2').focus();
  }

  if ($('#transfer-owner')) bind('transfer-owner', async ({id}) => {
    const target = eligible.find(user => user.id === id);
    if (!target || !confirm('Transferir a titularidade para ' + target.name + '? Sua conta voltará a ser Administrador.')) return;
    await api('transfer_owner', {id});
    await refresh('Titularidade transferida.');
  });
  if ($('#add-account')) $('#add-account').onclick = () => accountForm();
  if (manageCatalogue) {
    const form = $('#skill-catalogue');
    const {operation, previous, name} = form.elements;
    const updateCatalogueFields = () => {
      previous.required = operation.value !== 'create';
      previous.closest('label').hidden = !previous.required;
      name.required = operation.value !== 'delete';
      name.closest('label').hidden = !name.required;
    };
    operation.onchange = updateCatalogueFields;
    updateCatalogueFields();
    bind('skill-catalogue', async data => {
      await api('skill_catalogue', data);
      await refresh('Catálogo atualizado.');
    });
  }
  for (const field of ['person-search','person-status','person-skill']) $('#'+field).oninput = () => {
    peoplePage = 1;
    listPeople();
  };
  listPeople();
  if (admin) {
    const links = $('#import-links');
    const linked = state.linked_people || [];
    links.innerHTML = linked.map(person => {
      const current = state.users.find(user => user.id === person.account_id);
      return `<div class="offer"><div><b>${escape(person.name)}</b><div class="meta">Conta vinculada: ${escape(current ? current.name + ' · @' + current.login : 'indisponível')}</div></div>
        <button type="button" data-linked="${escape(person.id)}">Editar vínculo</button></div>`;
    }).join('') || '<p class="meta">Nenhum vínculo manual confirmado.</p>';
    links.querySelectorAll('[data-linked]').forEach(button => {
      button.onclick = () => {
        const person = linked.find(person => person.id === button.dataset.linked);
        const card = $('#person-card');
        card.hidden = false;
        card.innerHTML = `<h2 tabindex="-1">Vínculo de ${escape(person.name)}</h2>
          <p class="meta">A alteração afeta as atribuições importadas vinculadas a esta conta. Trocas aprovadas são preservadas. Pedidos em aberto das atribuições alteradas serão encerrados.</p>
          <form id="change-person-link"><label>Vincular a outra conta<select name="id" required><option value="">Selecione</option>
          ${state.users.filter(user => user.active && user.id !== person.account_id).map(user =>
            `<option value="${escape(user.id)}">${escape(user.name)} · @${escape(user.login)}</option>`).join('')}</select></label>
          <div class="actions"><button class="primary">Salvar novo vínculo</button><button type="button" id="undo-person-link">Desfazer vínculo</button></div>
          <p class="form-error status error" role="alert"></p></form>`;
        const update = async id => {
          const result = await api('change_person_link', {person_id:person.id,previous_id:person.account_id,id});
          peopleSelection = id ? '' : person.id;
          await refresh((id ? 'Vínculo alterado.' : 'Vínculo desfeito. Cadastro voltou para Sem acesso.') +
            ' Atribuições atualizadas: ' + result.updated + '.');
        };
        bind('change-person-link', async ({id}) => {
          if (confirm('Salvar o vínculo com a nova conta selecionada?')) await update(id);
        });
        $('#undo-person-link').onclick = event => {
          if (confirm('Desfazer o vínculo? As atribuições afetadas voltam a ficar sem acesso.')) {
            run(event.currentTarget, () => update(null), card.querySelector('.form-error'));
          }
        };
        card.querySelector('h2').focus();
      };
    });
  }
  if (peopleSelection) showPerson(peopleSelection, 'Dados');

}

function showLoadingView(title) {
  screen.classList.remove('view-enter');
  screen.innerHTML = `<h1>${escape(title)}</h1>
    <p class="meta" role="status">Carregando…</p>
    <div class="grid" aria-hidden="true">${Array.from({length:4}, () => `
      <div class="card panel stack loading-card">
        <span class="skeleton"></span><span class="skeleton"></span>
        <span class="skeleton"></span><span class="skeleton"></span>
      </div>`).join('')}</div>`;
}

function animateView() {
  screen.classList.add('view-enter');
}

let navigating = false;
nav.onclick = mobileNavItems.onclick = async event => {
  const button = event.target.closest('[data-tab]');
  if (!button || navigating) return;
  const fromMobile = mobileNav.open;
  if (fromMobile) mobileNav.close();
  const next = button.dataset.tab;
  if (next === active) return;
  const previous = active;
  const previousContent = [...screen.childNodes];
  navigating = true;
  appHeader.inert = true;
  notice();
  showLoadingView(tabs[next]);
  try {
    state = await api('state');
    active = next;
    applyTheme();
    render();
    animateView();
    window.scrollTo({top:0, behavior:'instant'});
  } catch (error) {
    active = previous;
    screen.replaceChildren(...previousContent);
    notice(error.message, true);
  } finally {
    navigating = false;
    appHeader.inert = false;
    if (fromMobile) mobileNavToggle.focus({preventScroll:true});
    else nav.querySelector('[aria-current="page"]')?.focus({preventScroll:true});
  }
};
screen.onclick = event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,id,offer} = button.dataset;
  if (action === 'cancel_swap_request' && !window.confirm('Cancelar este pedido de troca? Sua atribuição será mantida.')) return;
  const messages = {cancel_swap_request:'Pedido de troca cancelado.',offer:'Oferta enviada para aprovação.',approve:'Troca aprovada e escala atualizada.',
    reject:'Pedido recusado.',reject_offer:'Oferta recusada. O pedido pode receber outra oferta.',toggle:'Acesso atualizado.',bootstrap_owner:'Owner inicializado.'};
  run(button, async () => { await api(action,{id,offer}); await refresh(messages[action]); });
};
async function logout() {
  await api('logout',{device:localStorage.getItem('scalify.push.device')});
  localStorage.removeItem('scalify.push.device');
  $('#notifications-dialog').close();
  hideToast();
  compatibleOnly = false;
  active = 'schedule';
  peopleSelection = '';
  await refresh();
}
$('#logout').onclick = event => run(event.currentTarget, logout);
const notificationDialog = $('#notifications-dialog');
let unreadOnly = false;

function updateNotificationCount() {
  const count = (state.notifications || []).filter(item => !item.read).length;
  $('#notifications-count').textContent = count > 99 ? '99+' : count;
  $('#notifications-count').hidden = count === 0;
  $('#notifications-bell').setAttribute('aria-label', count ? `Notificações, ${count} não lidas` : 'Notificações');
}

function notificationSwap(item) {
  if (item.swap_request) return item.swap_request;
  if (item.title !== 'Troca aprovada') return null;
  // Avisos antigos não guardavam o ID do pedido. Só vincular quando o registro coincide.
  const matches = (state.requests || []).filter(request => request.status === 'approved' &&
    request.row.id === item.row && Math.abs(request.approved_at - item.at) < 5 &&
    [request.owner, request.approved_id].includes(state.user.id));
  return matches.length === 1 ? matches[0].id : null;
}

function notificationAssignment(item, row, account) {
  if (!row || row.owner !== account) return false;
  const kind = item.id.split(':', 1)[0];
  const key = kind + ':' + row.id + ':' + assignmentVersion(row);
  if (kind === 'cancel') return Boolean(row.cancelled) && item.id === key;
  if (row.cancelled) return false;
  if (kind === 'reminder') return item.id === key + ':' + account;
  return ['publication', 'confirm', 'swap'].includes(kind) && item.id === key;
}

const notificationClock = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function notificationTime(timestamp, prefix = 'Aviso em ') {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp * 1000);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(notificationClock.formatToParts(date).map(({type,value}) => [type,value]));
  return `<time class="notification-time meta" datetime="${date.toISOString()}">${prefix}${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}</time>`;
}

function notificationSchedule(item, rowsById) {
  const schedule = item.schedule ?? rowsById.get(item.row);
  if (!schedule) return '';
  const [year, month, date] = schedule.date.split('-');
  return `<p class="notification-schedule"><strong>Escala</strong> <time datetime="${escape(schedule.date)}">${escape(date)}/${escape(month)}/${escape(year)}</time> · ${escape(schedule.event)} · ${escape(schedule.role)}</p>`;
}

function showNotifications() {
  const items = (state.notifications || []).filter(item => !unreadOnly || !item.read);
  $('#notifications-all').setAttribute('aria-pressed', String(!unreadOnly));
  $('#notifications-unread').setAttribute('aria-pressed', String(unreadOnly));
  $('#notifications-read').disabled = !(state.notifications || []).some(item => !item.read);
  const list = $('#notifications-items');
  const scrollTop = list.scrollTop;
  const rowsById = new Map((state.rows || []).map(row => [row.id, row]));
  const markup = items.map(item => `<article class="notification-item">
    <strong>${escape(item.title)}${item.read ? '' : '<span class="notification-dot" aria-label="Não lida"></span>'}</strong>
    ${notificationTime(item.at)}
    ${notificationSchedule(item, rowsById)}
    <p class="meta">${escape(item.body)}</p>
    <button type="button" data-notice-id="${escape(item.id)}">${notificationSwap(item) ? 'Ver troca' : item.title === 'Confirmação solicitada' ? 'Ver atribuição' : 'Abrir escala'}</button>
    ${item.read ? '' : `<button type="button" data-read-id="${escape(item.id)}">Marcar como lida</button>`}
  </article>`).join('') || '<p class="meta">Nenhuma notificação nesta lista.</p>';
  if (list.dataset.markup !== markup) {
    list.innerHTML = markup;
    list.dataset.markup = markup;
    list.scrollTop = scrollTop;
  }
  $('#notifications-push').textContent = localStorage.getItem('scalify.push.device')
    ? 'Desativar avisos no dispositivo' : 'Ativar avisos no dispositivo';
  updateNotificationCount();
}

async function fetchNotifications() {
  const account = state.user?.id;
  if (!account) return;
  const {items} = await api('notifications');
  if (state.user?.id !== account) return;
  state.notifications = items;
  if (notificationDialog.open) showNotifications();
  else updateNotificationCount();
}

$('#notifications-bell').onclick = () => {
  showNotifications();
  openScrollableDialog(notificationDialog);
  fetchNotifications().catch(error => { $('#notifications-status').textContent = error.message; });
  const device = localStorage.getItem('scalify.push.device');
  const account = state.user.id;
  if (device) api('push_device', {device}).then(({enabled}) => {
    if (state.user?.id !== account || localStorage.getItem('scalify.push.device') !== device) return;
    if (!enabled) localStorage.removeItem('scalify.push.device');
    if (notificationDialog.open) showNotifications();
  }).catch(() => {});
};
$('#notifications-close').onclick = () => notificationDialog.close();
$('#notifications-all').onclick = () => { unreadOnly = false; showNotifications(); };
$('#notifications-unread').onclick = () => { unreadOnly = true; showNotifications(); };
$('#notifications-read').onclick = event => run(event.currentTarget, async () => {
  await api('notification_read', {id:'all'});
  await fetchNotifications();
}, $('#notifications-status'));
$('#notifications-items').onclick = event => {
  const button = event.target.closest('[data-notice-id],[data-read-id]');
  if (!button) return;
  const id = button.dataset.noticeId || button.dataset.readId;
  const item = state.notifications.find(entry => entry.id === id);
  if (!item) return;
  run(button, async () => {
    await api('notification_read', {id});
    if (button.dataset.readId) {
      await fetchNotifications();
      return;
    }
    const swap = notificationSwap(item);
    const closed = new Promise(resolve => notificationDialog.addEventListener('close', resolve, {once:true}));
    notificationDialog.close();
    await closed;
    active = swap ? 'wall' : 'schedule';
    if (swap) compatibleOnly = false;
    await refresh();
    let anchor;
    if (swap) {
      anchor = document.querySelector(`[data-notification-swap="${CSS.escape(swap)}"]`);
    } else {
      const row = state.rows.find(entry => entry.id === item.row);
      const date = item.schedule?.date ?? row?.date;
      const available = notificationAssignment(item, row, state.user.id);
      if (date) {
        $('#month').value = date.slice(0,7);
        if (date < state.today) {
          $('#show-past').checked = true;
          if (available) notice('As escalas passadas foram reexibidas para abrir esta atribuição.');
        }
        if (available && row.cancelled) $('#show-cancelled-events').checked = true;
        $('#month').dispatchEvent(new Event('input'));
      }
      if (available) {
        anchor = document.querySelector(`[data-notification-row="${CSS.escape(row.id)}"]`);
      }
    }
    if (!anchor) {
      notice(swap ? 'O pedido de troca deste aviso está indisponível.' : 'A atribuição deste aviso foi alterada, cancelada ou está indisponível.');
      return;
    }
    const cancelledDetails = anchor.closest('.cancelled-event-summary');
    if (cancelledDetails) cancelledDetails.open = true;
    anchor.classList.add('notification-target');
    if (!swap) anchor.closest('.schedule-card')?.classList.add('notification-target-card');
    anchor.tabIndex = -1;
    anchor.focus({preventScroll:true});
    anchor.scrollIntoView({block:'center'});
  }, $('#notifications-status'));
};
$('#notifications-push').onclick = event => run(event.currentTarget, async () => {
  const saved = localStorage.getItem('scalify.push.device');
  if (saved) {
    await api('push_unsubscribe',{device:saved});
    localStorage.removeItem('scalify.push.device');
    showNotifications();
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    throw new Error('Avisos indisponíveis neste navegador. No iPhone, abra o Scalify pela Tela de Início.');
  // Safari exige que o pedido de permissão comece no clique.
  if (await Notification.requestPermission() !== 'granted')
    throw new Error('Notificações bloqueadas. Permita notificações para o Scalify nas configurações do Chrome e do Android.');
  const {key} = await api('push_config',{});
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active)
    throw new Error('O serviço de notificações ainda não está pronto. Feche e abra o Scalify e tente novamente.');
  const bytes = Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-key.length%4)%4)), c => c.charCodeAt(0));
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const existingKey = new Uint8Array(subscription.options.applicationServerKey || []);
    if (existingKey.length !== bytes.length || !existingKey.every((value, index) => value === bytes[index])) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    } catch (error) {
      throw new Error(`O Chrome não conseguiu registrar o push (${error.name}). Confira a conexão e as permissões de notificação.`);
    }
  }
  const {device} = await api('push_subscribe',subscription.toJSON());
  localStorage.setItem('scalify.push.device',device);
  showNotifications();
  $('#notifications-status').textContent = 'Avisos ativados. Enfileiramos um push de teste para este dispositivo.';
}, $('#notifications-status'));
setInterval(() => {
  if (!document.hidden) fetchNotifications().catch(() => {});
}, 30000);

async function start() {
  showLoadingView('Painel de Escalas');
  try {
    await refresh();
    animateView();
  } catch (error) {
    screen.innerHTML = `<section class="card panel stack">
      <h1>Painel de Escalas</h1>
      <p role="alert">Não foi possível carregar o Scalify.</p>
      <button type="button">Tentar novamente</button>
    </section>`;
    screen.querySelector('button').onclick = start;
  }
}

start();

