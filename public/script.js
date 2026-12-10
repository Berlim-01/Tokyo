const $ = s => document.querySelector(s);
const dialog = $("#devDialog"), audio = $("#bgMusic");
let bannerUpload = "", musicUpload = "";
const safeUrl = value => { try { const u = new URL(value, location.origin); return ["http:","https:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } };
async function api(url, options={}) {
  const r = await fetch(url, { credentials:"same-origin", ...options, headers:{ ...(options.body instanceof FormData ? {} : {"Content-Type":"application/json"}), ...(options.headers||{}) }});
  const data = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(data.error || "Falha na solicitação.");
  return data;
}
function mediaElement(url, label) {
  const clean = safeUrl(url); if (!clean) return null;
  if (/\.mp4($|\?)/i.test(clean)) { const v=document.createElement("video"); v.src=clean; v.autoplay=true; v.loop=true; v.muted=true; v.playsInline=true; v.setAttribute("aria-label",label); return v; }
  const img=document.createElement("img"); img.src=clean; img.alt=label; return img;
}
async function loadPublic() {
  try {
    const data=await api("/api/public");
    const banner=$("#bannerArea"); banner.replaceChildren();
    const media=mediaElement(data.banner,"Banner TOKYO RPG");
    if(media){banner.hidden=false;banner.append(media)}else banner.hidden=true;
    const ads=$("#ads"); ads.replaceChildren();
    if(!data.ads.length){ads.innerHTML='<p class="muted">Nenhum anúncio publicado ainda.</p>';return}
    data.ads.forEach(ad=>{
      const card=document.createElement("article");card.className="ad";
      const visual=mediaElement(ad.imageUrl,ad.title);if(visual)card.append(visual);
      const body=document.createElement("div");body.className="ad-body";
      const title=document.createElement("h3");title.textContent=ad.title;body.append(title);
      const desc=document.createElement("p");desc.textContent=ad.description||"";body.append(desc);
      const links=document.createElement("div");links.className="ad-links";
      const target=safeUrl(ad.targetUrl), insta=safeUrl(ad.instagramUrl);
      if(target){const a=document.createElement("a");a.href=target;a.target="_blank";a.rel="noopener";a.textContent="Ver oferta";links.append(a)}
      if(insta){const a=document.createElement("a");a.href=insta;a.target="_blank";a.rel="noopener";a.textContent="Instagram";links.append(a)}
      body.append(links);card.append(body);ads.append(card);
    });
    const musicUrl = safeUrl(data.music) || "/audio/tenho-medo-reverb.mp3";
    if (audio.getAttribute("src") !== musicUrl) audio.src = musicUrl;
    $("#musicStatus").textContent = "Tenho Medo (Slowed + Reverb)";
    try { await audio.play(); $("#musicToggle").textContent = "Ⅱ"; }
    catch { $("#musicStatus").textContent = "Toque em ▶ para iniciar a música"; }
  } catch(e){$("#ads").textContent="Não foi possível carregar os anúncios."}
}
$("#musicToggle").addEventListener("click",async()=>{if(!audio.src){$("#musicStatus").textContent="O administrador ainda não enviou a música.";return}try{if(audio.paused){await audio.play();$("#musicToggle").textContent="Ⅱ"}else{audio.pause();$("#musicToggle").textContent="▶"}}catch{$("#musicStatus").textContent="Não foi possível iniciar o áudio."}});
$("#volume").addEventListener("input",e=>audio.volume=Number(e.target.value));audio.volume=.55;
$("#openDev").onclick=()=>{dialog.showModal();$("#devMessage").textContent=""};$("#closeDev").onclick=()=>dialog.close();
async function upload(file){const f=new FormData();f.append("file",file);return api("/api/dev/upload",{method:"POST",body:f})}
$("#loginBtn").onclick=async()=>{try{await api("/api/dev/login",{method:"POST",body:JSON.stringify({password:$("#devPassword").value})});$("#loginBox").hidden=true;$("#adminBox").hidden=false;await loadAdmin()}catch(e){$("#devMessage").textContent=e.message}};
async function loadAdmin(){try{const ads=await api("/api/dev/ads");const box=$("#adminAds");box.replaceChildren();ads.forEach(a=>{const row=document.createElement("div");row.className="admin-item";const t=document.createElement("span");t.textContent=a.title+(a.active?" — ativo":" — pausado");const toggle=document.createElement("button");toggle.textContent=a.active?"Pausar":"Ativar";toggle.onclick=async()=>{await api(`/api/dev/ads/${a.id}`,{method:"PATCH",body:JSON.stringify({active:!a.active})});loadAdmin();loadPublic()};const del=document.createElement("button");del.textContent="Excluir";del.onclick=async()=>{if(confirm("Excluir este anúncio?")){await api(`/api/dev/ads/${a.id}`,{method:"DELETE"});loadAdmin();loadPublic()}};row.append(t,toggle,del);box.append(row)})}catch(e){$("#devMessage").textContent=e.message}}
$("#publishAd").onclick=async()=>{try{let imageUrl="";if($("#adFile").files[0])imageUrl=(await upload($("#adFile").files[0])).url;await api("/api/dev/ads",{method:"POST",body:JSON.stringify({title:$("#adTitle").value,description:$("#adDescription").value,imageUrl,targetUrl:$("#adTarget").value,instagramUrl:$("#adInstagram").value})});$("#devMessage").textContent="Anúncio publicado.";["#adTitle","#adDescription","#adTarget","#adInstagram","#adFile"].forEach(s=>$(s).value="");await loadAdmin();await loadPublic()}catch(e){$("#devMessage").textContent=e.message}};
$("#saveMedia").onclick=async()=>{try{let banner=bannerUpload,music=musicUpload;if($("#bannerFile").files[0])banner=(await upload($("#bannerFile").files[0])).url;if($("#musicFile").files[0])music=(await upload($("#musicFile").files[0])).url;await api("/api/dev/settings",{method:"POST",body:JSON.stringify({banner,music})});$("#devMessage").textContent="Mídias salvas.";await loadPublic()}catch(e){$("#devMessage").textContent=e.message}};
$("#logoutBtn").onclick=async()=>{await api("/api/dev/logout",{method:"POST"});$("#adminBox").hidden=true;$("#loginBox").hidden=false;$("#devPassword").value=""};
loadPublic();
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
$("#musicSearch").addEventListener("submit", e => {
  e.preventDefault();
  const query = $("#musicQuery").value.trim();
  if (!query) return;
  const url = "https://www.youtube.com/results?search_query=" + encodeURIComponent(query);
  window.open(url, "_blank", "noopener,noreferrer");
});
