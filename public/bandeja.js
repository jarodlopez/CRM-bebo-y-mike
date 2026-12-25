// Respaldo de la hoja (antes «Bandeja»): leads que manda la hoja de Google Sheets. Escoges cuáles cargar al CRM.
(function(){
var rows=[],sel={},q='',busy=false;
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
var open={};
var ETQ={nombre:'Nombre',telefono:'Teléfono',telefono2:'Teléfono 2',whatsapp:'WhatsApp',correo:'Correo',fecha:'Fecha de registro',canal:'Canal',origen:'Origen',fuente:'Fuente',formulario:'Formulario',
  agendamiento:'Agendamiento',etapa:'Estatus',propietario:'Propietario',vendedor:'Vendedor',asistencia:'Asistencia',cierre:'Cierre - Pago',vehiculo:'Vehículo de interés',citaFecha:'Fecha de la cita',
  proxAccion:'Próxima acción',proximo:'Próximo seguimiento',ultimo:'Última gestión',ultimoContacto:'Último contacto',notas:'Notas',historial:'Historial',etiquetas:'Etiquetas',prioridad:'Prioridad',
  reactivado:'Reactivación',pestana:'Pestaña',mes:'Mes de cita',id:'ID'};
function val(r,k){var v=r[k];return v==null?'':(typeof v==='object'?JSON.stringify(v):String(v))}
function vis(){var t=q.toLowerCase();return rows.filter(function(r){return !t||Object.keys(r).map(function(k){return val(r,k)}).join(' ').toLowerCase().indexOf(t)>=0})}
function detalle(r){
  var ks=Object.keys(ETQ).filter(function(k){return k!=='id'&&val(r,k)!==''});
  Object.keys(r).forEach(function(k){if(ks.indexOf(k)<0&&k!=='id'&&k!=='cargado'&&val(r,k)!=='')ks.push(k)});
  return '<tr class="bj-d"><td></td><td colspan="13"><div class="bj-grid">'+ks.map(function(k){return '<div><small>'+esc(ETQ[k]||k)+'</small><span>'+esc(val(r,k))+'</span></div>'}).join('')+'</div></td></tr>';
}
function draw(){
  var el=document.getElementById('bjBody'),v=vis(),n=Object.keys(sel).length;
  document.getElementById('bjN').textContent=n;
  el.innerHTML=!rows.length?'<p>El respaldo está vacío. Activa el script de la hoja para que mande los leads.</p>':
    '<div class="tw"><table class="kb-tb"><tr><th></th><th>Nombre</th><th>Teléfono</th><th>Correo</th><th>Fecha</th><th>Canal / Fuente</th><th>Vehículo</th><th>Agendamiento</th><th>Estatus</th><th>Vendedor</th><th>Cita</th><th>Asistencia</th><th>Cierre</th><th>Notas</th></tr>'+
    v.map(function(r){return '<tr class="bj-r" data-open="'+esc(r.id)+'"><td>'+(r.cargado?'<span title="Ya está en el CRM">En CRM</span>':'<input type="checkbox" data-bj="'+esc(r.id)+'"'+(sel[r.id]?' checked':'')+'>')+
      '</td><td><b>'+esc(r.nombre)+'</b><br><small>'+esc(r.pestana)+'</small></td><td>'+esc(r.telefono||r.whatsapp)+'</td><td>'+esc(r.correo)+'</td><td>'+esc(r.fecha)+'</td><td>'+esc([r.canal,r.origen||r.fuente||r.formulario].filter(Boolean).join(' / '))+'</td><td>'+esc(r.vehiculo)+
      '</td><td>'+esc(r.agendamiento)+'</td><td>'+esc(r.etapa)+'</td><td>'+esc(r.vendedor||r.propietario)+'</td><td>'+esc(r.citaFecha)+'</td><td>'+esc(r.asistencia)+'</td><td>'+esc(r.cierre)+'</td><td class="nt" title="'+esc(r.notas||r.historial)+'">'+esc(r.notas||r.historial)+'</td></tr>'+(open[r.id]?detalle(r):'');}).join('')+'</table></div><p class="user">Toca una fila para ver todos sus datos.</p>';
}
function load(){
  document.getElementById('bjBody').innerHTML='<p>Cargando…</p>';
  return window.bandejaLoad().then(function(r){rows=r.sort(function(a,b){return a.cargado-b.cargado||String(b.fecha).localeCompare(String(a.fecha))});sel={};draw()})
    .catch(function(e){document.getElementById('bjBody').innerHTML='<p>No se pudo leer el respaldo de la hoja: '+esc(e.message)+'</p>'});
}
window.renderBandeja=function(){
  var el=document.getElementById('v-bandeja');
  if(!el.dataset.ready){
    el.dataset.ready='1';
    el.innerHTML='<div class="kb-top"><input id="bjQ" placeholder="Buscar (nombre, teléfono, agendamiento, pestaña)">'+
      '<button class="btn" id="bjAll">Seleccionar todos</button><button class="btn" id="bjNone">Quitar selección</button>'+
      '<button class="btn p" id="bjGo"><span>Cargar seleccionados (<span id="bjN">0</span>)</span></button><button class="btn" id="bjRe">Actualizar</button></div><div id="bjBody"></div>';
    document.getElementById('bjQ').addEventListener('input',function(e){q=e.target.value.trim();draw()});
    document.getElementById('bjAll').onclick=function(){vis().forEach(function(r){if(!r.cargado)sel[r.id]=1});draw()};
    document.getElementById('bjNone').onclick=function(){sel={};draw()};
    document.getElementById('bjRe').onclick=load;
    el.addEventListener('click',function(e){if(e.target.closest('input,button,a'))return;var tr=e.target.closest('tr[data-open]');if(!tr)return;var id=tr.dataset.open;if(open[id])delete open[id];else open[id]=1;draw()});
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
