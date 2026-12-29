// Guía de llamada: guion, preguntas, objeciones, mensajes y datos internos.
// El contenido vive en la base (kb/guia), detrás del login. Mientras no se cargue uno, se muestra el de ejemplo (guia-ejemplo.json).
(function(){
var GUION=[],PREGUNTAS=[],OBJ=[],WA=[],DATOS=[],loaded=false,ejemplo=false;
function setKB(k){GUION=k.guion||[];PREGUNTAS=k.preguntas||[];OBJ=k.obj||[];WA=k.wa||[];DATOS=k.datos||[];loaded=true}
var TABS=[['guion','Llamada'],['preg','Preguntas'],['obj','Objeciones'],['wa','WhatsApp'],['datos','Datos internos']];
var st={tab:'guion',q:'',nombre:'',interes:''};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function fill(t){return t.replace(/\[NOMBRE\]/g,st.nombre||'[NOMBRE]').replace(/\[INTERÉS\]/g,st.interes||'[INTERÉS]').replace(/\[NEGOCIO\]/g,NEG.nombre).replace(/\[ASESOR\]/g,asesorNom())}
function match(a){var q=st.q.toLowerCase();return !q||a.join(' ').toLowerCase().indexOf(q)>=0}
function card(t,b,copy){return '<div class="kb-c"><b>'+esc(t)+'</b>'+(copy?' <button class="btn kb-cp">Copiar</button>':'')+'<div class="kb-t">'+esc(fill(b)).replace(/\n/g,'<br>')+'</div></div>'}
function body(){
  if(st.tab==='guion')return GUION.filter(match).map(function(x){return card(x[0],x[1])}).join('');
  if(st.tab==='preg')return PREGUNTAS.filter(match).map(function(x){return card(x[0],'• '+x[1].split('|').join('\n• '))}).join('');
  if(st.tab==='obj')return OBJ.filter(match).map(function(x){return card('“'+x[0]+'”',x[1])}).join('');
  if(st.tab==='wa')return WA.filter(match).map(function(x){return card(x[0],x[1],true)}).join('');
  return '<p class="kb-warn">Uso interno. No se le dice al cliente.</p>'+DATOS.filter(match).map(function(x){return card(x[0],x[1])}).join('');
}
window.renderGuia=function(){
  var el=document.getElementById('v-guia');
  if(!el.dataset.ready){
    el.dataset.ready='1';
    el.innerHTML='<div class="kb-top"><div class="kb-tabs">'+TABS.map(function(t){return '<button data-kb="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>'+
      '<label class="btn">Cargar contenido<input type="file" id="kbFile" accept=".json" class="hide"></label><input id="kbQ" placeholder="Buscar en la guía (ej. precio, cita)"><input id="kbN" placeholder="Nombre del cliente"><input id="kbV" placeholder="Producto o servicio de interés"></div><div id="kbBody"></div>';
    el.addEventListener('click',function(e){
      var k=e.target.dataset.kb;if(k){st.tab=k;draw();return}
      if(e.target.classList.contains('kb-cp')){var t=e.target.parentNode.querySelector('.kb-t').innerText;navigator.clipboard.writeText(t);e.target.textContent='Copiado'}
    });
    document.getElementById('kbFile').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;f.text().then(function(t){var k=JSON.parse(t);return window.kbSave(k).then(function(){ejemplo=false;setKB(k);draw();alert('Contenido de la guía guardado')})}).catch(function(err){alert('No se pudo cargar: '+err.message)})});
    [['kbQ','q'],['kbN','nombre'],['kbV','interes']].forEach(function(p){document.getElementById(p[0]).addEventListener('input',function(e){st[p[1]]=e.target.value.trim();draw()})});
  }
  if(loaded)return draw();
  document.getElementById('kbBody').innerHTML='<p>Cargando…</p>';
  window.kbLoad().then(function(k){if(k)return k;ejemplo=true;return fetch('guia-ejemplo.json').then(function(r){return r.json()})}).then(function(k){setKB(k);draw()}).catch(function(err){document.getElementById('kbBody').innerHTML='<p>No se pudo leer la guía: '+esc(err.message)+'</p>'});
};
function draw(){
  document.querySelectorAll('#v-guia [data-kb]').forEach(function(b){b.classList.toggle('on',b.dataset.kb===st.tab)});
  document.getElementById('kbBody').innerHTML=(ejemplo?'<p class="kb-warn">Este contenido es de ejemplo. <a href="guia-ejemplo.json" download>Descárgalo</a>, cámbialo por el de tu negocio y súbelo con «Cargar contenido».</p>':'')+(body()||'<p>Nada coincide con la búsqueda.</p>');
}
})();
