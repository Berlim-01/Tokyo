const $ = (s) => document.querySelector(s);
const authView = $('#authView'), gameView = $('#gameView');
let currentUser = null;
const shopItems = [
  { name: 'Kit de agente', desc: 'Equipamento básico para iniciar sua jornada.', price: 80, icon: '▣' },
  { name: 'Dossiê secreto', desc: 'Um arquivo especial para sua coleção.', price: 120, icon: '▤' },
  { name: 'Emblema Tokyo', desc: 'Mostre sua identidade dentro da operação.', price: 200, icon: '✦' }
];
function message(el, text, error=false) { el.textContent = text || ''; el.classList.toggle('error', !!error); }
async function api(url, options={}) {
  const response = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(options.headers||{}) }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Ocorreu um erro.');
  return data;
}
function showAuth() { authView.classList.remove('hidden'); gameView.classList.add('hidden'); $('#logoutBtn').classList.add('hidden'); }
function showGame(user) {
  currentUser = user; authView.classList.add('hidden'); gameView.classList.remove('hidden'); $('#logoutBtn').classList.remove('hidden');
  $('#playerName').textContent = user.name.toUpperCase(); $('#levelValue').textContent = user.level;
  $('#xpValue').textContent = `${user.xp} XP`; $('#xpCard').textContent = `${user.xp} XP`;
  $('#coinsValue').textContent = Number(user.coins).toLocaleString('pt-BR');
  $('#adminNav').classList.toggle('hidden', user.role !== 'admin');
}
async function refreshDashboard() {
  const data = await api('/api/dashboard');
  showGame(data.user);
  $('#missionsValue').textContent = data.completedMissions;
  $('#missionsList').innerHTML = data.missions.map(m => `
    <article class="mission-card"><span class="mission-no">OPERAÇÃO #${String(m.id).padStart(2,'0')}</span>
    <h3>${escapeHtml(m.title)}</h3><p>${escapeHtml(m.description)}</p>
    <div class="reward"><span>◈ <b>${m.reward}</b> créditos</span><span>✦ <b>${m.xp_reward}</b> XP</span></div>
    <button class="btn ${m.completed?'btn-ghost':'btn-red'}" data-complete="${m.id}" ${m.completed?'disabled':''}>${m.completed?'CONCLUÍDA':'CONCLUIR MISSÃO'}</button></article>`).join('') || '<p class="muted">Nenhuma missão ativa no momento.</p>';
  $('#inventoryList').innerHTML = data.inventory.length ? data.inventory.map(i => `<div class="inventory-item"><span>ITEM DE OPERAÇÃO</span><strong>${escapeHtml(i.item_name)}</strong><span>Quantidade: ${i.quantity}</span></div>`).join('') : '<p class="muted">Seu inventário está vazio. Visite o mercado para adquirir itens.</p>';
  $('#shopList').innerHTML = shopItems.map(i => `<article class="shop-card"><span class="mission-no">${i.icon} / TOKYO SUPPLY</span><h3>${i.name}</h3><p>${i.desc}</p><div class="price">${i.price} <small>CRÉDITOS</small></div><button class="btn btn-red" data-buy="${i.name}">ADQUIRIR ITEM</button></article>`).join('');
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b===btn));
  $('#loginForm').classList.toggle('hidden', btn.dataset.tab !== 'login');
  $('#registerForm').classList.toggle('hidden', btn.dataset.tab !== 'register');
  message($('#authMessage'),'');
}));
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.currentTarget);
  try { const d = await api('/api/auth/login',{method:'POST',body:JSON.stringify(Object.fromEntries(f))}); await refreshDashboard(); message($('#gameMessage'),'Bem-vindo de volta à operação.'); }
  catch(err){ message($('#authMessage'),err.message,true); }
});
$('#registerForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.currentTarget);
  try { await api('/api/auth/register',{method:'POST',body:JSON.stringify(Object.fromEntries(f))}); await refreshDashboard(); message($('#gameMessage'),'Conta criada. Recrutamento concluído!'); }
  catch(err){ message($('#authMessage'),err.message,true); }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/api/auth/logout',{method:'POST'}); showAuth(); });
$('#missionsList').addEventListener('click', async e => {
  const btn = e.target.closest('[data-complete]'); if(!btn) return;
  try { const d = await api(`/api/missions/${btn.dataset.complete}/complete`,{method:'POST',body:'{}'}); await refreshDashboard(); message($('#gameMessage'),d.message); }
  catch(err){ message($('#gameMessage'),err.message,true); }
});
$('#shopList').addEventListener('click', async e => {
  const btn = e.target.closest('[data-buy]'); if(!btn) return;
  try { const d = await api('/api/shop/buy',{method:'POST',body:JSON.stringify({item:btn.dataset.buy})}); await refreshDashboard(); message($('#gameMessage'),d.message); }
  catch(err){ message($('#gameMessage'),err.message,true); }
});
document.querySelectorAll('.nav-btn').forEach(btn => btn.addEventListener('click', async () => {
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active',b===btn));
  document.querySelectorAll('.content-section').forEach(s=>s.classList.add('hidden'));
  $(`#${btn.dataset.section}Section`).classList.remove('hidden');
  if(btn.dataset.section==='ranking') await loadRanking();
  if(btn.dataset.section==='admin') await loadAdmin();
}));
async function loadRanking() {
  try { const d=await api('/api/ranking'); $('#rankingList').innerHTML=d.ranking.map((p,i)=>`<div class="ranking-row"><span class="rank-num">#${i+1}</span><div><strong>${escapeHtml(p.name)}</strong><br><small>NÍVEL ${p.level}</small></div><b>${p.xp} XP</b></div>`).join('') || '<p class="muted">Ainda não há jogadores no ranking.</p>'; }
  catch(e){message($('#gameMessage'),e.message,true);}
}
async function loadAdmin() {
  try {
    const d=await api('/api/admin/overview');
    $('#adminUsers').innerHTML=d.users.map(u=>`<div class="admin-user"><div><strong>${escapeHtml(u.name)}</strong><small>${escapeHtml(u.email)} · ${u.coins} créditos</small></div><button class="mini-btn" data-player="${u.id}">+/- CRÉDITOS</button></div>`).join('');
    $('#adminMissions').innerHTML=d.missions.map(m=>`<div class="admin-mission"><span>${escapeHtml(m.title)} <small>(${m.active?'ATIVA':'PAUSADA'})</small></span><button class="mini-btn" data-toggle="${m.id}">${m.active?'PAUSAR':'ATIVAR'}</button></div>`).join('');
  } catch(e){message($('#gameMessage'),e.message,true);}
}
$('#adminUsers').addEventListener('click', async e=>{
  const b=e.target.closest('[data-player]'); if(!b)return;
  const raw=prompt('Digite quantos créditos deseja adicionar (ex.: 100) ou retirar (ex.: -50):');
  if(raw===null)return; const amount=Number(raw);
  try{await api(`/api/admin/users/${b.dataset.player}/coins`,{method:'PATCH',body:JSON.stringify({amount})});await loadAdmin();message($('#gameMessage'),'Carteira atualizada.');}
  catch(err){message($('#gameMessage'),err.message,true);}
});
$('#adminMissions').addEventListener('click',async e=>{
  const b=e.target.closest('[data-toggle]');if(!b)return;
  try{await api(`/api/admin/missions/${b.dataset.toggle}/toggle`,{method:'PATCH',body:'{}'});await loadAdmin();}
  catch(err){message($('#gameMessage'),err.message,true);}
});
$('#missionForm').addEventListener('submit',async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
  data.reward=Number(data.reward);data.xp=Number(data.xp);
  try{await api('/api/admin/missions',{method:'POST',body:JSON.stringify(data)});e.currentTarget.reset();await loadAdmin();message($('#gameMessage'),'Missão publicada.');}
  catch(err){message($('#gameMessage'),err.message,true);}
});
(async()=>{try{const d=await api('/api/me');await refreshDashboard();}catch{showAuth();}})();
