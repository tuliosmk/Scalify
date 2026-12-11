'use strict';
const byId = id => document.getElementById(id);
const profile = byId('profile');
const controls = byId('filters');
const cards = byId('cards');
const dialog = byId('details');
const events = [
  {team:'Mídia', date:'13/12/2026', title:'Culto de celebração', role:'Supervisão', person:'Rafael Costa'},
  {team:'Louvor', date:'13/12/2026', title:'Culto de celebração', role:'Voz', person:'Ana Souza'},
  {team:'Recepção', date:'20/12/2026', title:'Domingo Manhã', role:'Acolhimento', person:'Rafael Lima'}
];
let confirmed = false;
let approved = false;
const actionDetails = {
  'Habilidades':'Neste perfil, você pode criar, editar e excluir habilidades da Mídia.',
  'Criar evento':'O novo evento será cadastrado para o departamento Mídia.',
  'Importar escala':'A prévia e a publicação serão feitas no departamento Mídia.',
  'Gerar escala':'A geração usará as pessoas e habilidades cadastradas na Mídia.',
  'Indisponibilidade':'Neste perfil, você pode cadastrar a sua indisponibilidade.'
};
function renderCards(){
  const leader = profile.value === 'leader';
  const team = leader ? 'Mídia' : byId('department').value;
  cards.innerHTML = events.filter(item => !team || item.team === team).map(item => {
    const media = item.team === 'Mídia';
    return `<article class="card"><div class="row"><small>${item.date}</small><span class="chip">${item.team}</span></div>
      <h2>${item.title}</h2><div class="assignment"><small>${item.role}</small>
      <strong>${media && approved ? 'Beatriz Alves' : item.person}</strong>
      <span>${media && confirmed && !approved ? 'Confirmada' : 'Pendente'}</span></div>
      ${leader && media && !approved && !confirmed ? '<div class="actions"><button class="primary" data-confirm>Confirmar atribuição</button></div>' : ''}</article>`;
  }).join('');
  if(leader){
    cards.insertAdjacentHTML('beforeend', `<article class="card"><h2>Troca na Mídia</h2>
      <p>Rafael Costa e Beatriz Alves · Supervisão</p>
      ${approved ? '<p><strong>Aprovada por Rafael Costa</strong></p><p class="muted">Efetivada em 11/12/2026 às 10:30 · Horário ilustrativo</p>' :
      '<p class="muted">Aguardando aprovação</p><div class="actions"><button data-approve>Aprovar troca</button></div>'}</article>`);
  }
}
function render(){
  const leader = profile.value === 'leader';
  byId('scope').textContent = leader ? 'Mídia' : 'Todos os departamentos da igreja';
  byId('tools').innerHTML = leader ? Object.keys(actionDetails).map(action => `<button data-example="${action}">${action}</button>`).join('') : '';
  controls.innerHTML = leader ? '<span class="chip">Mídia</span>' :
    '<label for="department">Departamento</label><select id="department"><option value="">Todos</option><option>Mídia</option><option>Louvor</option><option>Recepção</option></select>';
  byId('department')?.addEventListener('change', renderCards);
  renderCards();
}
profile.addEventListener('change', () => {
  render();
  byId('status').textContent = 'Perfil ativo: ' + profile.selectedOptions[0].textContent;
});
byId('tools').addEventListener('click', event => {
  const action = event.target.dataset.example;
  if (!action) return;
  byId('dialog-title').textContent = action;
  byId('dialog-text').textContent = actionDetails[action];
  dialog.showModal();
});
cards.addEventListener('click', event => {
  if (profile.value !== 'leader') return;
  if (event.target.matches('[data-confirm]')) {
    confirmed = true;
    byId('status').textContent = 'Atribuição confirmada.';
  } else if (event.target.matches('[data-approve]')) {
    approved = true;
    byId('status').textContent = 'Troca aprovada. As atribuições da troca estão pendentes de confirmação.';
  } else return;
  renderCards();
});
render();
