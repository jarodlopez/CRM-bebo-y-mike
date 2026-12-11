// Bandeja: leads que manda la hoja de Google Sheets. Escoges cuáles cargar al CRM.
(function(){
var rows=[],sel={},q='',busy=false;
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function vis(){var t=q.toLowerCase();return rows.filter(function(r){return !t||[r.nombre,r.telefono,r.correo,r.canal,r.origen,r.agendamiento,r.etapa,r.pestana].join(' ').toLowerCase().indexOf(t)>=0})}
function draw(){
  var el=document.getElementById('bjBody'),v=vis(),n=Object.keys(sel).length;
  document.getElementById('bjN').textContent=n;
  el.innerHTML=!rows.length?'<p>La bandeja está vacía. Activa el script de la hoja para que mande los leads.</p>':
    '<table class="kb-tb"><tr><th></th><th>Nombre</th><th>Teléfono</th><th>Canal / Fuente</th><th>Agendamiento</th><th>Estatus</th><th>Pestaña</th></tr>'+
    v.map(function(r){return '<tr><td>'+(r.cargado?'<span title="Ya está en el CRM">✓ en CRM</span>':'<input type="checkbox" data-bj="'+esc(r.id)+'"'+(sel[r.id]?' checked':'')+'>')+
      '</td><td>'+esc(r.nombre)+'</td><td>'+esc(r.telefono||r.whatsapp)+'</td><td>'+esc([r.canal,r.origen].filter(Boolean).join(' / '))+'</td><td>'+esc(r.agendamiento)+'</td><td>'+esc(r.etapa)+'</td><td>'+esc(r.pestana)+'</td></tr>'}).join('')+'</table>';
}
function load(){
  document.getElementById('bjBody').innerHTML='<p>Cargando…</p>';
  return window.bandejaLoad().then(function(r){rows=r.sort(function(a,b){return a.cargado-b.cargado||String(b.fecha).localeCompare(String(a.fecha))});sel={};draw()})
    .catch(function(e){document.getElementById('bjBody').innerHTML='<p>No se pudo leer la bandeja: '+esc(e.message)+'</p>'});
}
window.renderBandeja=function(){
  var el=document.getElementById('v-bandeja');
  if(!el.dataset.ready){
    el.dataset.ready='1';
    el.innerHTML='<div class="kb-top"><input id="bjQ" placeholder="Buscar (nombre, teléfono, agendamiento, pestaña)">'+
      '<button class="btn" id="bjAll">Seleccionar todos</button><button class="btn" id="bjNone">Quitar selección</button>'+
      '<button class="btn p" id="bjGo">Cargar seleccionados (<span id="bjN">0</span>)</button><button class="btn" id="bjRe">Actualizar</button></div><div id="bjBody"></div>';
    document.getElementById('bjQ').addEventListener('input',function(e){q=e.target.value.trim();draw()});
    document.getElementById('bjAll').onclick=function(){vis().forEach(function(r){if(!r.cargado)sel[r.id]=1});draw()};
    document.getElementById('bjNone').onclick=function(){sel={};draw()};
    document.getElementById('bjRe').onclick=load;
    el.addEventListener('change',function(e){var id=e.target.dataset.bj;if(!id)return;if(e.target.checked)sel[id]=1;else delete sel[id];document.getElementById('bjN').textContent=Object.keys(sel).length});
    document.getElementById('bjGo').onclick=function(){
      var items=rows.filter(function(r){return sel[r.id]&&!r.cargado});
      if(!items.length||busy)return;
      if(!confirm('¿Cargar '+items.length+' leads al CRM?'))return;
      busy=true;
      window.bandejaCargar(items).then(function(n){busy=false;alert(n+' leads cargados al CRM');if(window.load)window.load();return load()})
        .catch(function(e){busy=false;alert('No se pudieron cargar: '+e.message)});
    };
  }
  load();
};
})();
