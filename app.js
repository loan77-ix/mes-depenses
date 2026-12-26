{
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const CATS=['Alimentation','Transport','Logement','Eau et électricité','Téléphone et internet','Santé','Études','Vêtements','Loisirs','Autre'];
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const sum=a=>a.reduce((t,x)=>t+x.montant,0);
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
let db=null,items=[],ready=false,saved={date:0,n:0},urls=[],installer=null;
let month=today().slice(0,7),cat='',due=false,conf={devise:'XOF',budget:0},cur=null;

const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:conf.devise}).format(n);
function parse(s){
  s=String(s).replace(/[\s\u00a0\u202f]/g,'');
  if(conf.devise==='XOF')s=s.replace(/[.,](?=\d{3}(\D|$))/g,'');
  s=s.replace(',','.');
  return /^\d+(\.\d+)?$/.test(s)?Math.round(s*100)/100:NaN;
}
const show=n=>String(n).replace('.',',');
const say=t=>{$('status').hidden=!t;$('status').textContent=t||''};
const dname=d=>{const s=new Date(d+'T12:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});return s[0].toUpperCase()+s.slice(1)};

function draw(){
  const m=items.filter(x=>x.date.startsWith(month));
  const mn=new Date(month+'-15T12:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  $('mois').textContent=mn[0].toUpperCase()+mn.slice(1);
  $('total').textContent=ready?money(sum(m)):'…';
  const dd=m.filter(x=>!x.payee);
  $('sub').textContent=!ready?'Chargement':!m.length?'Aucune dépense ce mois-ci':m.length+(m.length>1?' dépenses':' dépense')+(dd.length?', dont '+money(sum(dd))+' à payer':'');
  $('budget').hidden=!(ready&&conf.budget>0);
  if(conf.budget>0){const r=conf.budget-sum(m);
    $('budget').querySelector('i').style.width=Math.min(100,sum(m)/conf.budget*100)+'%';
    $('budget').querySelector('p').textContent=r>=0?'Reste '+money(r)+' sur un budget de '+money(conf.budget):'Budget dépassé de '+money(-r)}
  const by=CATS.map(c=>[c,sum(m.filter(x=>x.categorie===c))]).filter(c=>c[1]>0).sort((a,b)=>b[1]-a[1]);
  $('cats').hidden=!by.length;
  $('catlist').innerHTML=by.map(([c,v])=>`<button class="cat" data-c="${esc(c)}" aria-pressed="${c===cat}"><span>${esc(c)}<b>${esc(money(v))}</b></span><i style="width:${v/by[0][1]*100}%"></i></button>`).join('');
  $('fall').setAttribute('aria-pressed',!due);$('fdue').setAttribute('aria-pressed',due);
  $('fcat').hidden=!cat;$('fcat').textContent=cat+' ×';$('fcat').setAttribute('aria-label','Retirer le filtre '+cat);
  const q=norm($('q').value.trim());
  const l=(q?items:m).filter(x=>(!due||!x.payee)&&(!cat||x.categorie===cat)&&(!q||norm([x.libelle,x.note,x.categorie,x.montant].join(' ')).includes(q)))
    .sort((a,b)=>b.date.localeCompare(a.date)||(b.cree||0)-(a.cree||0));
  $('lt').textContent=q?'Résultats : '+money(sum(l)):'Dépenses';
  const days=[...new Set(l.map(x=>x.date))];
  $('list').innerHTML=days.map(d=>{const g=l.filter(x=>x.date===d);
    return `<div class="day"><span>${esc(dname(d))}</span><span>${esc(money(sum(g)))}</span></div>`+g.map(x=>`<button class="row" data-id="${esc(x.id)}"><span>${esc(x.libelle||x.categorie)}<small>${esc(x.categorie)}${x.piece?', facture jointe':''}${x.payee?'':' <em>à payer</em>'}</small></span><b>${esc(money(x.montant))}</b></button>`).join('')}).join('')
    ||(ready?`<p class="empty">${q||cat||due?'Aucune dépense ne correspond à ces filtres.':'Rien pour ce mois. Ajoute ta première dépense avec le bouton en bas : le montant suffit, la photo de la facture est facultative.'}</p>`:'');
  $('libs').innerHTML=[...new Set(items.map(x=>x.libelle).filter(Boolean))].map(s=>`<option value="${esc(s)}">`).join('');
}

/* Stockage local (IndexedDB) : depenses, pieces (photos et PDF), reglages */
const wait=q=>new Promise((ok,ko)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
const open=()=>new Promise((ok,ko)=>{const q=indexedDB.open('mes-depenses',1);
  q.onupgradeneeded=()=>['depenses','pieces','reglages'].forEach(n=>q.result.createObjectStore(n));
  q.onsuccess=()=>ok(q.result);q.onerror=()=>ko(q.error)});
/* Tout passe dans une seule transaction : soit tout est écrit, soit rien. */
const write=f=>new Promise((ok,ko)=>{const t=db.transaction(['depenses','pieces','reglages'],'readwrite');
  t.oncomplete=()=>ok();t.onabort=t.onerror=()=>ko(t.error);f(n=>t.objectStore(n))});
const read=n=>db.transaction(n).objectStore(n);
async function load(){items=await wait(read('depenses').getAll());ready=true;draw();remind()}
function remind(){
  const n=items.filter(x=>x.maj>saved.date).length,j=saved.date?Math.floor((Date.now()-saved.date)/864e5):null;
  $('rappel').hidden=!(n>=10||(n&&j>=30));
  $('rappel').querySelector('p').textContent=n+(n>1?' dépenses ne sont pas encore sauvegardées.':' dépense n\'est pas encore sauvegardée.');
  $('last').textContent='Tes données sont uniquement sur ce téléphone. '+(saved.date?'Dernière sauvegarde : '+new Date(saved.date).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})+'.':'Aucune sauvegarde pour le moment.');
}
function go(m){month=m;draw()}
function shift(n){const d=new Date(+month.slice(0,4),+month.slice(5)-1+n,15);go(d.getFullYear()+'-'+pad(d.getMonth()+1))}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);

/* cur = dépense en cours de saisie : id, old (dépense d'origine), piece, drop (pièces à supprimer), touched */
const url=b=>{const u=URL.createObjectURL(b);urls.push(u);return u};
async function piece(){
  const c=cur,p=c.piece;urls.splice(0).forEach(u=>URL.revokeObjectURL(u));
  $('fn').textContent=c.file?c.file.name:p?'Remplacer la facture':'Photo ou PDF de la facture';
  $('piece').hidden=true;$('piece').textContent='';if(!p)return;
  const b=await wait(read('pieces').get(p.id));if(cur!==c||c.piece!==p)return;
  c.url=b?url(b):'';
  $('piece').innerHTML=(!b?'<span>Facture introuvable</span>':b.type==='application/pdf'?`<a href="${esc(c.url)}" target="_blank" rel="noopener">Ouvrir le PDF</a>`:`<button type="button" data-see style="padding:0"><img alt="Voir la facture" src="${esc(c.url)}"></button>`)+'<button type="button" class="plain" data-rm>Retirer</button>';
  $('piece').hidden=false;
}
function openForm(x){
  cur={id:x?.id||newId(),old:x||null,piece:x?.piece||null,drop:[],file:null,touched:!!x};
  $('ft').textContent=x?'Modifier la dépense':'Nouvelle dépense';
  $('montant').value=x?show(x.montant):'';$('lib').value=x?.libelle||'';$('date').value=x?.date||today();
  $('cat').value=x?.categorie||'Alimentation';$('due').checked=x?!x.payee:false;$('note').value=x?.note||'';$('file').value='';
  $('err').textContent='';$('del').hidden=!x;$('del').textContent='Supprimer cette dépense';delete $('del').dataset.ok;
  piece();$('dlg').showModal();if(!x)$('montant').focus();
}
async function shrink(f){
  if(!f.type.startsWith('image/'))return f;
  try{const b=await createImageBitmap(f),k=Math.min(1,1600/Math.max(b.width,b.height)),c=document.createElement('canvas');
    c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(b,0,0,c.width,c.height);
    return await new Promise(r=>c.toBlob(o=>r(o||f),'image/jpeg',.8))}catch{return f}
}
const why=e=>e?.name==='QuotaExceededError'?'Le stockage du téléphone est plein. Libère de l\'espace, puis réessaie.':'Échec de l\'enregistrement. Réessaie. ('+(e?.name||'erreur')+')';
const PIECE=/^(image\/[\w.+-]+|application\/pdf)$/;

async function save(e){
  e.preventDefault();if($('save').disabled)return;
  const c=cur,n=parse($('montant').value);
  if(!(n>0)){$('err').textContent='Indique un montant, par exemple 2500.';$('montant').focus();return}
  if(!c.touched)$('date').value=today();
  const date=$('date').value;
  if(!/^\d{4}-\d\d-\d\d$/.test(date)){$('err').textContent='Choisis une date.';return}
  if(!db){$('err').textContent='Le stockage du téléphone n\'est pas accessible.';return}
  if(c.file&&!PIECE.test(c.file.type)){$('err').textContent='Choisis une photo ou un PDF.';return}
  $('err').textContent='';$('save').disabled=$('del').disabled=true;$('save').textContent='Enregistrement…';
  try{
    const f=c.file&&await shrink(c.file),p=f?{id:newId(),type:f.type}:c.piece,drop=[...c.drop];
    if(f&&c.piece)drop.push(c.piece.id);
    const x={id:c.id,montant:n,libelle:$('lib').value.trim(),date,categorie:$('cat').value,payee:!$('due').checked,note:$('note').value.trim(),piece:p,cree:c.old?.cree||Date.now(),maj:Date.now()};
    await write(s=>{if(f)s('pieces').put(f,p.id);drop.forEach(i=>s('pieces').delete(i));s('depenses').put(x,x.id)});
    navigator.storage?.persist?.().catch(()=>{});
    $('dlg').close();month=date.slice(0,7);await load();
  }catch(x){$('err').textContent=why(x);}
  finally{$('save').disabled=$('del').disabled=false;$('save').textContent='Enregistrer'}
}
async function del(){
  const b=$('del'),c=cur;
  if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Appuie encore pour supprimer définitivement';return}
  b.disabled=$('save').disabled=true;
  try{await write(s=>{s('depenses').delete(c.id);if(c.old.piece)s('pieces').delete(c.old.piece.id)});$('dlg').close();await load()}
  catch(x){$('err').textContent='La suppression a échoué. Réessaie. ('+(x?.name||'erreur')+')'}
  finally{b.disabled=$('save').disabled=false}
}
async function saveSet(e){
  e.preventDefault();const old=conf.devise,t=$('bud').value.trim();conf={...conf,devise:$('devise').value};
  const b=t?parse(t):0;
  if(!Number.isFinite(b)||!db){conf={...conf,devise:old};$('serr').textContent=db?'Le budget doit être un nombre.':'Le stockage du téléphone n\'est pas accessible.';return}
  $('ssave').disabled=true;
  try{const n={devise:conf.devise,budget:b};await write(s=>s('reglages').put(n,'app'));conf=n;$('set').close()}
  catch(x){conf={...conf,devise:old};$('serr').textContent=why(x)}
  finally{$('ssave').disabled=false;draw()}
}
async function csv(){
  const c=s=>{s=String(s??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const rows=[...items].sort((a,b)=>a.date.localeCompare(b.date)).map(x=>[x.date.split('-').reverse().join('/'),c(x.libelle),c(x.categorie),show(x.montant),conf.devise,x.payee?'Payée':'À payer',c(x.note),x.piece?'Oui':'Non'].join(';'));
  give(new Blob(['\ufeff'+['Date;Commerçant;Catégorie;Montant;Devise;Statut;Note;Facture jointe',...rows].join('\r\n')],{type:'text/csv'}),'depenses-'+month.slice(0,4)+'.csv');
}
function give(b,name){const a=document.createElement('a'),u=URL.createObjectURL(b);a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}

/* Sauvegarde : un objet JSON par ligne (en-tête, dépenses, puis pièces en base64) */
const b64=b=>new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]||'');r.onerror=()=>ko(r.error);r.readAsDataURL(b)});
async function backup(){
  $('backup').disabled=$('rsave').disabled=true;$('smsg').textContent='Préparation de la sauvegarde…';
  try{
    const now=Date.now(),l=await wait(read('depenses').getAll()),out=[JSON.stringify({app:'mes-depenses',version:1,date:now,reglages:conf})+'\n'];
    for(const x of l)out.push(JSON.stringify({d:x})+'\n');
    for(const x of l)if(x.piece){const b=await wait(read('pieces').get(x.piece.id));if(b)out.push(new Blob([JSON.stringify({p:x.piece.id,t:b.type,b:await b64(b)})+'\n']))}
    out.push(JSON.stringify({fin:l.length})+'\n');
    give(new Blob(out,{type:'application/json'}),'sauvegarde-depenses-'+today()+'.json');
    saved={date:now};await write(s=>s('reglages').put(saved,'sauvegarde'));remind();
    $('smsg').textContent='Fichier créé dans les téléchargements. Copie-le hors du téléphone, par exemple sur Google Drive.';
  }catch(x){$('smsg').textContent='La sauvegarde a échoué. ('+(x?.name||'erreur')+')'}
  finally{$('backup').disabled=$('rsave').disabled=false}
}
async function* lines(f){
  const r=f.stream().pipeThrough(new TextDecoderStream()).getReader();let parts=[];
  for(;;){const {done,value}=await r.read();if(done)break;const a=value.split('\n');parts.push(a[0]);for(let i=1;i<a.length;i++){yield parts.join('');parts=[a[i]]}}
  if(parts.join('').trim())yield parts.join('');
}
const good=x=>x&&typeof x.id==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&Number.isFinite(x.montant)&&x.montant>0;
async function restore(){
  const f=$('restore').files[0];$('restore').value='';if(!f)return;
  $('smsg').textContent='Restauration…';
  try{
    let head=null,end=false;const ds=[],ps=new Map();
    for await(const t of lines(f)){const o=JSON.parse(t);
      if(!head){if(o.app!=='mes-depenses'||o.version!==1)throw 0;head=o}
      else if(good(o.d))ds.push({id:o.d.id,montant:o.d.montant,libelle:String(o.d.libelle??''),date:o.d.date,categorie:CATS.includes(o.d.categorie)?o.d.categorie:'Autre',payee:o.d.payee!==false,note:String(o.d.note??''),piece:o.d.piece?{id:String(o.d.piece.id),type:String(o.d.piece.type)}:null,cree:+o.d.cree||0,maj:+o.d.maj||0});
      else if(o.p&&PIECE.test(o.t)){const s=atob(o.b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);ps.set(o.p,new Blob([u],{type:o.t}))}
      else if('fin' in o)end=o.fin===ds.length}
    if(!head||!end)throw 0;
    const here=new Map(items.map(x=>[x.id,x])),add=ds.filter(x=>!here.has(x.id)||here.get(x.id).maj<x.maj),first=!items.length&&!conf.set;
    await write(s=>{for(const x of add){const o=here.get(x.id)?.piece;if(o&&o.id!==x.piece?.id)s('pieces').delete(o.id);s('depenses').put(x,x.id);if(x.piece&&ps.has(x.piece.id))s('pieces').put(ps.get(x.piece.id),x.piece.id)}
      if(first&&head.reglages)s('reglages').put(head.reglages,'app')});
    await settings();await load();
    $('devise').value=conf.devise;$('bud').value=conf.budget?show(conf.budget):'';
    $('smsg').textContent=add.length?add.length+(add.length>1?' dépenses restaurées.':' dépense restaurée.'):'Rien à restaurer : tout est déjà à jour.';
  }catch(x){$('smsg').textContent=x?.name==='QuotaExceededError'?why(x):'Ce fichier n\'est pas une sauvegarde complète. Rien n\'a été modifié.'}
}
async function settings(){
  const c=await wait(read('reglages').get('app')),s=await wait(read('reglages').get('sauvegarde'));
  if(c){try{new Intl.NumberFormat('fr',{style:'currency',currency:c.devise});conf={devise:c.devise,budget:+c.budget||0,set:1}}catch{}}
  if(s)saved=s;
}

$('cat').innerHTML=CATS.map(c=>`<option>${esc(c)}</option>`).join('');
$('prev').onclick=()=>shift(-1);$('next').onclick=()=>shift(1);
$('add').onclick=()=>openForm();$('form').onsubmit=save;$('del').onclick=del;
$('cancel').onclick=()=>$('dlg').close();
$('q').oninput=draw;$('fall').onclick=()=>{due=false;draw()};$('fdue').onclick=()=>{due=true;draw()};$('fcat').onclick=()=>{cat='';draw()};
$('catlist').onclick=e=>{const b=e.target.closest('[data-c]');if(b){cat=cat===b.dataset.c?'':b.dataset.c;draw()}};
$('list').onclick=e=>{const b=e.target.closest('[data-id]'),x=b&&items.find(i=>i.id===b.dataset.id);if(x)openForm(x)};
$('date').onchange=()=>{cur.touched=true};
$('lib').onchange=()=>{const x=!cur.old&&[...items].sort((a,b)=>b.cree-a.cree).find(i=>norm(i.libelle)===norm($('lib').value));if(x)$('cat').value=x.categorie};
$('file').onchange=()=>{cur.file=$('file').files[0]||null;piece()};
$('piece').onclick=e=>{
  if(e.target.closest('[data-rm]')){cur.drop.push(cur.piece.id);cur.piece=null;piece()}
  else if(e.target.closest('[data-see]')){$('voir').querySelector('img').src=cur.url;$('voir').showModal()}};
$('vclose').onclick=()=>$('voir').close();
$('openset').onclick=()=>{$('devise').value=conf.devise;$('bud').value=conf.budget?show(conf.budget):'';$('serr').textContent=$('smsg').textContent='';remind();$('set').showModal()};
$('scancel').onclick=()=>$('set').close();$('setform').onsubmit=saveSet;$('export').onclick=csv;$('backup').onclick=backup;$('restore').onchange=restore;
$('rsave').onclick=()=>{$('openset').click();backup()};


addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;$('install').hidden=false});
addEventListener('appinstalled',()=>{$('install').hidden=true});
$('install').onclick=()=>{installer?.prompt();$('install').hidden=true};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&db)load().catch(()=>{})});

(async()=>{
  draw();
  try{db=await open();await settings();await load()}
  catch{$('total').textContent='–';$('sub').textContent='';say('Le stockage du navigateur est bloqué. Ouvre la page dans Chrome, hors navigation privée.')}
  if('serviceWorker' in navigator)try{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;$('off').textContent='Prête à fonctionner sans internet.'}catch{$('off').textContent='Le mode hors ligne n\'est pas encore prêt : rouvre la page avec internet.'}
})();
}
