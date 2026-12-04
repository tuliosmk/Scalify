'use strict';

const $ = selector => document.querySelector(selector);
const screen = $('#screen');
const nav = $('#nav');
const icons = {'Redação':'✍️','Foto':'📸','Vídeo':'🎥','Vídeo Reels':'🎬','Vídeo TV':'📺','Designer':'🎨','Supervisão':'👨‍💼'};
const roleNames = {owner:'Owner', admin:'Administrador', supervisor:'Supervisor', volunteer:'Voluntário'};
const administrators = new Set(['owner', 'admin']);
const teamRoles = new Set(['volunteer', 'supervisor']);
const tabs = {schedule:'Escalas', wall:'Mural de trocas', settings:'Configurações'};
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

let toastTimer;

function hideToast() {
  clearTimeout(toastTimer);
  $('#settings-toast').hidden = true;
  $('#toast-message').replaceChildren();
  $('#toast-announcement').textContent = '';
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
  toastTimer = setTimeout(hideToast, 5000);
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
  render();
  notice(message);
}

function render() {
  const user = state.user;
  $('#logout').hidden = !user;
  nav.hidden = !user;
  $('#profile').textContent = user
    ? user.name + ' · ' + roleNames[user.role]
    : 'Mídia Verbo Janga';
  if (!user) {
    screen.innerHTML = `<section class="login card panel">
      ${hero('Escala da Mídia','Entre para consultar a escala e acompanhar as trocas.')}
      <form id="login"><label>Usuário<input name="login" autocomplete="username" required></label>
      <label>Senha<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="primary">Entrar</button><p class="form-error status error" role="alert"></p></form>
      ${state.demo ? '<p class="meta">Teste com admin, rebeca ou cassia. Senha de demonstração: teste1234.</p>' : ''}</section>`;
    bind('login', async fields => { await api('login', fields); active = 'schedule'; await refresh(); });
    return;
  }
  const admin = administrators.has(user.role);
  const canManage = admin || user.role === 'supervisor';
  if (!canManage && active === 'settings') active = 'schedule';
  nav.innerHTML = Object.entries(tabs).filter(([key]) => canManage || key !== 'settings')
    .map(([key,label]) => `<button data-tab="${key}" ${active===key?'aria-current="page"':''}>${label}</button>`).join('');
  if (active === 'schedule') schedule(admin);
  if (active === 'wall') wall(admin);
  if (active === 'settings') settings(admin);
}

function bind(id, fn) {
  const form = document.getElementById(id);
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    run(event.submitter || form.querySelector('button'), () => fn(data), form.querySelector('.form-error'));
  };
}

function schedule(admin) {
  const rows = [...state.rows].sort((a,b) => a.date.localeCompare(b.date));
  const months = [...new Set(rows.map(row => row.date.slice(0,7)))];
  const events = [...new Set(rows.map(row => row.event))];
  screen.innerHTML = hero('Escala da Mídia','Consulte os cultos, turnos e funções por mês.') + `
    <section class="tools" aria-label="Filtros da escala">
      <label>Buscar<input type="search" id="search" placeholder="Pessoa, função ou culto"></label>
      <label>Mês<select id="month"><option value="">Todos os meses</option>${months.map(m=>`<option value="${m}">${month(m)}</option>`).join('')}</select></label>
      <label>Culto ou turno<select id="event"><option value="">Todos</option>${events.map(e=>`<option>${escape(e)}</option>`).join('')}</select></label>
      ${admin ? '<button id="open-import" class="primary">Importar escala</button>' : ''}
      <label class="swap-filter"><span class="swap-switch"><input type="checkbox" role="switch" id="mine" aria-controls="calendar"><span class="swap-track" aria-hidden="true"></span></span>Minhas atribuições</label>
    </section><div id="calendar"></div>`;
  function filter() {
    const search = normalize($('#search').value.trim());
    const selectedMonth = $('#month').value;
    const event = $('#event').value;
    const groups = new Map();
    for (const row of rows) {
      if ((selectedMonth && !row.date.startsWith(selectedMonth)) || (event && row.event !== event) ||
        ($('#mine')?.checked && row.owner !== state.user.id)) continue;
      const key = JSON.stringify([row.date,row.event]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const shown = [...groups.values()].filter(group => !search ||
      group.some(row => normalize([row.event, row.role, row.name, day(row.date)].join(' ')).includes(search)));
    $('#calendar').innerHTML = months.map(m => {
      const cards = shown.filter(group => group[0].date.startsWith(m)).map(group => {
        const {date,event} = group[0];
        return `<article class="card ${/^culto/i.test(event)?'special':''}"><header>
          <time datetime="${date}">${day(date)}</time><h2>${escape(event)}</h2></header><ul>
          ${group.map(row => {
            const mine = row.owner === state.user.id;
            return `<li${mine ? ' class="own-assignment"' : ''}><span class="ico" aria-hidden="true">${icons[row.role] || '•'}</span><span>
              <strong>${escape(row.role)}</strong><b class="line">${escape(row.name)}</b>
              ${mine ? '<span class="assignment-label">Sua atribuição</span>' : ''}
            </span></li>`;
          }).join('')}</ul></article>`;
      });
      return cards.length ? `<h2 class="month">${month(m)}</h2><div class="grid">${cards.join('')}</div>` : '';
    }).join('') || '<p class="card panel meta">Nenhuma escala encontrada.</p>';
  }
  for (const field of document.querySelectorAll('.tools input,.tools select')) field.oninput = filter;
  if (admin) $('#open-import').onclick = importView;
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
    const months = [...new Set(result.rows.map(row => row.date.slice(0,7)))].sort();
    $('#preview').innerHTML = `<section class="card panel stack">
      <h2>Prévia da publicação</h2><div class="table" tabindex="0">
      <table><thead><tr><th>Data</th><th>Culto ou turno</th><th>Função</th><th>Voluntário</th></tr></thead><tbody>
      ${result.rows.map(row=>`<tr><td>${day(row.date)}</td><td>${escape(row.event)}</td><td>${escape(row.role)}</td><td>${escape(row.name)}</td></tr>`).join('')}
      </tbody></table></div><p class="meta">${result.rows.length} atribuições. A publicação substitui os dados dos meses incluídos e reaplica as trocas aprovadas quando encontra a atribuição original. Meses: ${months.map(month).join(', ')}.</p>
      <div><button class="primary" id="publish">Publicar escala</button></div></section>`;
    $('#publish').onclick = event => run(event.currentTarget, async () => {
      await api('publish', {id:result.id});
      await refresh('Escala publicada.');
    });
    $('#preview').scrollIntoView({block:'start'});
  });
}

function wall(admin) {
  const own = state.rows.filter(row=>row.owner===state.user.id &&
    !state.requests.some(request=>request.status==='open' && request.row.id===row.id));
  const skills = new Set((state.user.skills || []).map(normalize));
  const qualifiedFor = role => skills.has(normalize(role));
  const status = {open:'Aberto', approved:'Aprovado', rejected:'Recusado', outdated:'Atribuição substituída'};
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
      const open = request.status === 'open';
      const offered = request.offers.some(offer=>offer.id===state.user.id);
      const other = open && request.owner!==state.user.id && !offered;
      const qualified = qualifiedFor(row.role);
      const canOffer = other && qualified;
      const canModerate = admin && request.owner !== state.user.id && !offered;
      return `<article class="card panel stack swap-card"><span class="pill pill--${escape(request.status)}">${status[request.status]}</span>
        <h2>${day(row.date)} · ${escape(row.event)}</h2>
        <div class="line">${icons[row.role]||''} ${escape(row.role)} · ${escape(row.name)}</div>
        ${request.reason?`<div class="meta line">${escape(request.reason)}</div>`:''}
        ${request.approved?`<div class="own line">Assumiu: ${escape(request.approved)} · Aprovação: ${escape(request.approved_by)}</div>`:''}
        ${open?request.offers.map(offer=>`<div class="offer"><span class="line">${escape(offer.name)} · Oferta pendente</span>
          ${canModerate?`<button class="primary" data-action="approve" data-id="${request.id}" data-offer="${offer.id}">Aprovar</button>`:''}</div>`).join(''):''}
        <div class="actions">${canOffer?`<button class="primary" data-action="offer" data-id="${request.id}">Oferecer-me</button>`:''}
        ${offered && open ? '<span class="own">Oferta enviada · aguardando aprovação</span>' : ''}
        ${other&&!qualified?`<span class="meta">Para assumir, você precisa da habilidade ${escape(row.role)}.</span>`:''}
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
  const owner = state.user.role === 'owner';
  const eligible = state.users.filter(u => u.id !== state.user.id && u.active);
  const roleOptions = (roles, selected) => roles.map(role =>
    `<option value="${role}" ${role===selected?'selected':''}>${roleNames[role]}</option>`).join('');
  screen.innerHTML = hero('Configurações','Gerencie os dados e os acessos da equipe.') +
    (state.can_bootstrap_owner ? '<section class="card panel stack"><h2>Titularidade</h2><p>Inicialize o Owner com a sua conta administrativa. Depois, você pode transferir a titularidade para a conta vinculada à escala.</p><div><button data-action="bootstrap_owner">Inicializar Owner</button></div></section>' : '') +
    (owner && eligible.length ? `<section class="card panel stack"><h2>Titularidade</h2>
     <form id="transfer-owner"><label>Conta ativa<select name="id" required><option value="">Selecione</option>
     ${eligible.map(u => `<option value="${u.id}">${escape(u.name)} · ${escape(u.login)}</option>`).join('')}</select></label>
     <div><button>Transferir titularidade</button></div><p class="form-error status error" role="alert"></p></form></section>` : '') +
    (admin ? `
    <section class="card panel stack"><h2>Criar conta</h2>
    <form id="account"><label>Nome completo conforme a escala<input name="name" maxlength="120" required></label>
    <label>Usuário<input name="login" maxlength="100" required></label>
    <label>Senha inicial<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label>
    <label>Perfil<select name="role">${roleOptions(owner ? ['volunteer','supervisor','admin'] : ['volunteer','supervisor'], 'volunteer')}</select></label>
    <div><button class="primary">Criar conta</button></div><p class="form-error status error" role="alert"></p></form></section>
    <section class="card panel stack"><h2>Contas cadastradas</h2>
    ${state.users.map(u=>`<div class="offer"><span class="line"><b>${escape(u.name)}</b><br>
    <span class="meta">${escape(u.login)} · ${roleNames[u.role]} · ${u.active?'Ativo':'Inativo'}</span></span>
    <div class="actions">
    ${u.id!==state.user.id && u.role!=='owner' && (owner || teamRoles.has(u.role)) ? `<button data-action="toggle" data-id="${u.id}">${u.active?'Desativar':'Ativar'}</button>`:''}
    ${owner && u.id!==state.user.id && u.role!=='owner' ? `<form class="role-form" data-id="${u.id}"><label>Perfil de ${escape(u.name)}<select name="role">${roleOptions(['volunteer','supervisor','admin'],u.role)}</select></label><button>Salvar perfil</button></form>`:''}
    </div></div>`).join('')}</section>` : '');
  const volunteers = state.users.filter(u => owner || u.id === state.user.id ||
    (admin ? teamRoles.has(u.role) : u.role === 'volunteer'));
  if (volunteers.length) {
    screen.insertAdjacentHTML('beforeend', `<section class="card panel stack"><h2>Habilidades dos voluntários</h2>
      <form id="skills"><label>Voluntário<select name="id">
      ${volunteers.map(u=>`<option value="${u.id}">${escape(u.name)}</option>`).join('')}</select></label>
      <label>E-mail de contato<input type="email" id="person-email" maxlength="254"></label><div><button type="button" id="save-person">Salvar dados</button></div><div id="skill-options" class="stack"></div><div><button class="primary">Salvar habilidades</button></div><p class="form-error status error" role="alert"></p></form>
      </section>`);
    const form = $('#skills');
    const showSkills = () => {
      const user = volunteers.find(u=>u.id===form.elements.id.value);
      $('#person-email').value = user.email || '';
      $('#skill-options').innerHTML=(state.skills||[]).map(skill=>`<label class="check">
        <input type="checkbox" name="skill" value="${escape(skill)}"
        ${(user.skills||[]).some(s=>normalize(s)===normalize(skill))?'checked':''}> ${escape(skill)}</label>`).join('');
    };
    form.elements.id.onchange=showSkills;
    showSkills();
    $('#save-person').onclick = event => {
      const user = volunteers.find(u => u.id === form.elements.id.value);
      const email = $('#person-email').value.trim();
      run(event.currentTarget, async () => {
        await api('person_details', {id:user.id,email});
        user.email = email;
        showToast('Dados salvos', user.name);
      }, form.querySelector('.form-error'));
    };
    bind('skills', async data => {
      const user = volunteers.find(user => user.id === data.id);
      const skills = new FormData(form).getAll('skill');
      await api('skills', {id:data.id, skills});
      user.skills = skills;
      showToast('Habilidades salvas', 'As alterações de ' + user.name + ' foram salvas.');
    });
  }
  if ($('#transfer-owner')) bind('transfer-owner', async ({id}) => {
    const target = eligible.find(u => u.id === id);
    if (!target || !confirm('Transferir a titularidade para ' + target.name + '? Sua conta voltará a ser Administrador.')) return;
    await api('transfer_owner', {id});
    await refresh('Titularidade transferida.');
  });
  screen.querySelectorAll('.role-form').forEach(form => {
    form.onsubmit = event => {
      event.preventDefault();
      run(event.submitter, async () => {
        await api('account_role', {id:form.dataset.id,role:form.elements.role.value});
        await refresh('Perfil atualizado.');
      });
    };
  });
  if ($('#account')) bind('account', async data => {
    const form = $('#account');
    await api('account', data);
    form.reset();
    showToast('Acesso criado', data.name.trim() + ' já pode entrar no Scalify.');
    await refresh();
  });
}

nav.onclick = event => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  run(button, async () => {
    active = button.dataset.tab;
    await refresh();
    nav.querySelector('[aria-current="page"]')?.focus();
  });
};
screen.onclick = event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,id,offer} = button.dataset;
  const messages = {offer:'Oferta enviada para aprovação.',approve:'Troca aprovada e escala atualizada.',
    reject:'Pedido recusado.',toggle:'Acesso atualizado.',bootstrap_owner:'Owner inicializado.'};
  run(button, async () => { await api(action,{id,offer}); await refresh(messages[action]); });
};
$('#logout').onclick = event => run(event.currentTarget, async () => {
  await api('logout',{});
  hideToast();
  compatibleOnly = false;
  active = 'schedule';
  await refresh();
});
refresh().catch(error => notice(error.message, true));

