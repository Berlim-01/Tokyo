const $ = (id) => document.getElementById(id);
const fresh = (name) => ({name,level:1,xp:0,hp:100,maxHp:100,energy:40,maxEnergy:40,credits:120,medkits:1,weapon:1,location:'SHINJUKU // RUA CENTRAL',missionDone:false,won:false});
let state = null;
const log = (message) => { const p=document.createElement('p'); p.textContent='› '+message; $('log-lines').prepend(p); };
function save(){ if(state){localStorage.setItem('tokyoRpgSave',JSON.stringify(state));log('Progresso salvo neste dispositivo.');}}
function load(){try{return JSON.parse(localStorage.getItem('tokyoRpgSave'));}catch{return null;}}
function render(){
 $('player-name').textContent=state.name;$('level').textContent=state.level;$('hp-label').textContent=`${state.hp} / ${state.maxHp}`;$('energy-label').textContent=`${state.energy} / ${state.maxEnergy}`;$('xp-label').textContent=`${state.xp} / ${state.level*100} XP`;$('credits').textContent=state.credits.toLocaleString('pt-BR');
 $('hp-bar').style.width=(state.hp/state.maxHp*100)+'%';$('energy-bar').style.width=(state.energy/state.maxEnergy*100)+'%';$('xp-bar').style.width=(state.xp/(state.level*100)*100)+'%';$('location-name').textContent=state.location;$('mission-count').textContent=state.missionDone?'0':'1';
 renderTab(document.querySelector('.tab.active')?.dataset.tab||'explore');
}
function renderTab(tab){
 const area=$('tab-content');
 if(tab==='explore') area.innerHTML=`<h3>ESCOLHA SEU PRÓXIMO PASSO</h3><p>Shinjuku está movimentada. Cada escolha pode render créditos, experiência ou problemas.</p><div class="action-grid"><button class="action-card" data-action="alley"><strong>⚔ Explorar o beco</strong><small>Investigue um sinal suspeito</small></button><button class="action-card" data-action="work"><strong>¥ Trabalho rápido</strong><small>Ganhe créditos honestamente</small></button><button class="action-card" data-action="rest"><strong>✚ Descansar</strong><small>Recupere HP e energia</small></button></div>`;
 if(tab==='missions') area.innerHTML=`<h3>MISSÕES DISPONÍVEIS</h3><div class="mission"><div><b>01 — RUMORES DE SHINJUKU</b><br><small>Investigue o beco e descubra quem está causando problemas. Recompensa: 80 XP · ¥100</small></div>${state.missionDone?'<span>CONCLUÍDA ✓</span>':'<button data-action="alley">INVESTIGAR</button>'}</div>`;
 if(tab==='inventory') area.innerHTML=`<h3>INVENTÁRIO</h3><div class="item-row"><span>Kit médico <small>× ${state.medkits}</small></span><button data-action="heal" ${state.medkits<1?'disabled':''}>USAR</button></div><div class="item-row"><span>Arma improvisada <small>nível ${state.weapon}</small></span><span>EQUIPADA</span></div><p>Seus itens acompanham seu personagem durante a jornada.</p>`;
}
function gainXp(amount){state.xp+=amount;while(state.xp>=state.level*100){state.xp-=state.level*100;state.level++;state.maxHp+=10;state.hp=state.maxHp;state.maxEnergy+=5;state.energy=state.maxEnergy;log(`Subiu para o nível ${state.level}! HP e energia aumentaram.`);}}
function action(type){
 if(type==='rest'){state.hp=state.maxHp;state.energy=state.maxEnergy;log('Você descansou. HP e energia restaurados.');}
 if(type==='work'){state.credits+=45;state.energy=Math.max(0,state.energy-5);gainXp(15);log('Trabalho concluído: +¥45 e +15 XP.');}
 if(type==='heal'){if(state.medkits>0&&state.hp<state.maxHp){state.medkits--;state.hp=Math.min(state.maxHp,state.hp+45);log('Kit médico usado: HP recuperado.');}else log('Não é possível usar o kit agora.');}
 if(type==='alley'){
   if(state.missionDone){log('O beco está tranquilo por enquanto.');}
   else if(state.energy<10){log('Energia insuficiente. Descanse antes de investigar.');}
   else {state.energy-=10;const damage=Math.floor(Math.random()*16)+5;state.hp=Math.max(1,state.hp-damage);state.missionDone=true;state.credits+=100;gainXp(80);log(`Você enfrentou um criminoso e venceu! Recebeu ¥100 e 80 XP. Perdeu ${damage} HP.`);}
 }
 render();save();
}
$('start-btn').addEventListener('click',()=>{const name=$('hero-name').value.trim()||'Akira';state=fresh(name);$('start-screen').classList.add('hidden');$('game-screen').classList.remove('hidden');log(`Personagem ${name} criado. Sua jornada começa em Shinjuku.`);render();save();});
document.querySelectorAll('.tab').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));btn.classList.add('active');renderTab(btn.dataset.tab);}));
$('tab-content').addEventListener('click',e=>{const btn=e.target.closest('[data-action]');if(btn&&!btn.disabled)action(btn.dataset.action);});
$('save-btn').addEventListener('click',save);
$('reset-btn').addEventListener('click',()=>{if(confirm('Apagar o progresso salvo e começar novamente?')){localStorage.removeItem('tokyoRpgSave');state=fresh('Akira');log('Novo jogo iniciado.');render();}});
const old=load();if(old){state=old;$('start-screen').classList.add('hidden');$('game-screen').classList.remove('hidden');log('Save encontrado. Progresso carregado automaticamente.');render();}
setInterval(()=>{$('clock').textContent=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});},1000);
