// Inventario del website de Bebo & Mike dentro del CRM.
// Lo lee /api/inventario (api/inventario.mjs) una vez al día: el día del inventario empieza a las 4:00 am de Puerto Rico.
// Aquí se guarda una copia en este navegador para no pedirlo cada vez y para seguir viendo la última lista buena si el website falla. No toca Firestore ni los leads.
(function(){
var KEY='inv_web'; // v:2 = la copia trae especificaciones y fotos; una anterior se vuelve a pedir
var D=leer(),pide=null,falla='',fallo=0;
function leer(){try{var d=JSON.parse(localStorage.getItem(KEY)||'null');return d&&Array.isArray(d.u)&&d.u.length?d:null}catch(e){return null}}
function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
/** Mitsubishi es la marca de la casa: «Outlander 2027». Las demás llevan su marca: «Toyota Corolla Cross 2023». */
function nom(x,sinAnio){return ((/^mitsubishi$/i.test(x.mk||'')||!x.mk?'':x.mk+' ')+x.m+(sinAnio||!x.y?'':' '+x.y)).trim()}
/** ¿La copia es de hoy? Cuenta desde las 4:00 am (08:00 UTC). Si el website falló y llegó una lista vieja, se vuelve a intentar cada hora. */
function alDia(d,ahora){
  ahora=ahora||Date.now();if(!d)return false;
  var c=new Date(ahora);c.setUTCHours(8,0,0,0);if(c.getTime()>ahora)c.setUTCDate(c.getUTCDate()-1);
  return new Date(d.leido||d.t).getTime()>=c.getTime()||ahora-d.t<36e5;
}
/** fuerza = botón «Actualizar» · insiste = se abrió la pestaña Inventario (las fichas, si acaba de fallar, esperan 30 minutos) */
function cargar(fuerza,insiste){
  if(!fuerza&&(D&&D.v===2&&alDia(D)||!insiste&&Date.now()-fallo<18e5))return Promise.resolve(D);
  if(pide)return pide;
  pide=fetch('/api/inventario'+(fuerza?'?ya='+Date.now():'')).then(function(r){return r.json().catch(function(){return {}}).then(function(j){
    if(!r.ok||!j.ok||!Array.isArray(j.unidades)||!j.unidades.length)throw new Error(j.error||'el lector respondió '+r.status);
    falla='';fallo=0;D={v:2,t:Date.now(),leido:j.leido,parcial:!!j.parcial,u:j.unidades};
    try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
    return D;
  })}).catch(function(e){fallo=Date.now();falla=(e&&e.message)||String(e);return D}).then(function(d){pide=null;return d});
  return pide;
}
/** Unidades que coinciden con lo que quiere el cliente («outlander sport 2026», «Corolla»). Si pide un año que no hay, devuelve las de otros años. */
function buscar(txt){
  var t=(' '+norm(txt)+' ').replace(/ phev | hibrid[ao] | hybrid /,' plug in hybrid ').replace('plug in plug in','plug in'),c=[];if(!D||t.trim().length<2)return {u:[],anio:null};
  D.u.forEach(function(x){var m=norm(x.m);if(m&&t.indexOf(' '+m+' ')!==-1)c.push([m.length,x])});
  if(!c.length)D.u.forEach(function(x){var w=norm(x.m).split(' ')[0];if(w.length>3&&t.indexOf(' '+w+' ')!==-1)c.push([1,x])}); // «Eclipse» → Eclipse Cross
  var mx=c.reduce(function(a,b){return Math.max(a,b[0])},0),u=c.filter(function(b){return b[0]===mx}).map(function(b){return b[1]});
  var a=/\b(19|20)\d{2}\b/.exec(t),y=a?+a[0]:null,ex=y?u.filter(function(x){return x.y===y}):[];
  return {u:ex.length?ex:u,anio:y&&!ex.length&&u.length?y:null};
}
/** Agrupa por modelo, año y condición. */
function grupos(arr){
  var g={},o=[];arr.forEach(function(x){var k=[x.n?1:0,norm(nom(x)),x.y].join('|');if(!g[k]){g[k]={x:x,u:[]};o.push(g[k])}g[k].u.push(x)});
  return o.sort(function(a,b){return (b.x.n?1:0)-(a.x.n?1:0)||nom(a.x,1).localeCompare(nom(b.x,1))||(b.x.y||0)-(a.x.y||0)});
}
window.Inv={cargar:cargar,alDia:alDia,buscar:buscar,grupos:grupos,nom:nom,norm:norm,
  datos:function(){return D},falla:function(){return falla},
  /** «Hoy, 9:15 am» · cuándo se leyó el website */
  cuando:function(){if(!D)return '';var f=new Date(D.leido||D.t),p=function(n){return ('0'+n).slice(-2)};if(isNaN(f))return '';
    return typeof fSeg==='function'?fSeg(f.getFullYear()+'-'+p(f.getMonth()+1)+'-'+p(f.getDate()))+', '+((f.getHours()%12)||12)+':'+p(f.getMinutes())+(f.getHours()>=12?' pm':' am'):f.toLocaleString('es')},
  /** opciones para escoger el vehículo de interés */
  opciones:function(){var v={};return D?grupos(D.u).map(function(g){return [nom(g.x),g.u.length+(g.x.n?(g.u.length===1?' nuevo':' nuevos'):(g.u.length===1?' usado':' usados'))]}).filter(function(o){return v[o[0]]?false:(v[o[0]]=1)}):[]}};

/* ---------- vehículo de interés: lista para escoger y cuántos hay ---------- */
function pista(inp){
  var h=inp.parentNode.querySelector('.inv-h');if(!h){h=document.createElement('div');h.className='inv-h';inp.parentNode.appendChild(h)}
  var r=buscar(inp.value),n=r.u.length;
  if(!D||!inp.value.trim()||!n){h.innerHTML='';return}
  var ys=r.u.map(function(x){return x.y}).filter(Boolean),a=ys.filter(function(y,i){return ys.indexOf(y)===i}).sort();
  h.innerHTML='<button type="button" class="lnk" data-invver="'+esc(nom(r.u[0],1))+'">'+(r.anio?'No hay '+r.anio+' · ':'')+n+' en inventario'+(a.length?' ('+a.join(', ')+')':'')+'</button>';
}
function prepara(inp){
  if(inp.dataset.inv)return;inp.dataset.inv='1';
  var dl=document.getElementById('invDl');if(!dl){dl=document.createElement('datalist');dl.id='invDl';document.body.appendChild(dl)}
  inp.setAttribute('list','invDl');inp.setAttribute('autocomplete','off');
  var pinta=function(){dl.innerHTML=Inv.opciones().map(function(o){return '<option value="'+esc(o[0])+'" label="'+esc(o[1])+'"></option>'}).join('');if(inp.isConnected)pista(inp)};
  pinta();cargar().then(pinta);
  inp.addEventListener('input',function(){pista(inp)});
}
var cuerpo=document.getElementById('dBody');
if(cuerpo){
  new MutationObserver(function(){['e_vehiculo','n_vehiculo'].forEach(function(id){var i=document.getElementById(id);if(i)prepara(i)})}).observe(cuerpo,{childList:true});
  cuerpo.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-invver]');if(!b)return;document.getElementById('dClose').click();window.abrirInventario(b.dataset.invver)});
}
})();
