// Asistente de la ficha: resume el lead, dice el siguiente paso y prepara la respuesta de WhatsApp (api/asistente.mjs, con Gemini).
// No envía mensajes, no cuenta como gestión y no guarda nada por su cuenta: lo que detecta se guarda solo al pulsar «Guardar».
(function(){
var M={}; // lo pegado y lo contestado, por lead, mientras la página siga abierta: al repintar la ficha no se pierde
var CAMPOS=[['vehiculo','Vehículo'],['pfCuando','Cuándo compra'],['pfPago','Forma de pago'],['pfPronto','Pronto'],['pfMensual','Mensualidad'],['pfTrade','Trade-in'],['citaFecha','Cita']];
function est(id){return M[id]||(M[id]={txt:''})}
function limp(v){return String(v||'').trim()}
/** Lo que de verdad cambiaría en el lead */
function nuevos(l,r){return CAMPOS.filter(function(c){var v=limp((r.datos||{})[c[0]]),a=limp(l[c[0]]);return v&&v.toLowerCase()!==(c[0]==='citaFecha'?a.substring(0,16):a).toLowerCase()})}
function valor(k,v){return k==='citaFecha'?fCorta(v):v}
function precio(x){return x.p?'$'+x.p.toLocaleString('en-US'):'sin precio publicado'}
/** Unidades que encajan con lo que pide y, detrás, qué más hay. Es lo mismo que se ve en la página del dealer. */
function inventario(l,txt){
  var D=window.Inv&&Inv.datos();if(!D)return '';
  var b=Inv.buscar(txt||'').u;if(!b.length)b=Inv.buscar(l.vehiculo||'').u;
  var o=b.slice(0,12).map(function(x){return '- '+[Inv.nom(x),x.t,x.c,x.n?'nuevo':'usado',x.mi?x.mi.toLocaleString('en-US')+' millas':'',precio(x)].filter(Boolean).join(', ')});
  var g=Inv.grupos(D.u).slice(0,70).map(function(q){var p=q.u.map(function(x){return x.p}).filter(Boolean).sort(function(a,b){return a-b});return Inv.nom(q.x)+(q.x.n?' nuevo':' usado')+' ('+q.u.length+(p.length?', desde $'+p[0].toLocaleString('en-US'):'')+')'});
  return (o.length?'Unidades que coinciden:\n'+o.join('\n')+'\n':'')+'Todo lo que hay: '+g.join('; ');
}
function pedido(l,txt){
  var n=leadNums(l),ld={dias:n.dias,intentos:n.intentos,sinResp:n.sinResp};
  ['etapa','vehiculo','canal','citaFecha','asistencia','historial','pfCuando','pfPago','pfPronto','pfMensual','pfTrade'].forEach(function(k){ld[k]=String(l[k]||'')});
  // «privado» solo sirve para que el servidor sepa qué quitar del texto: no se envía a Gemini
  return {mensaje:txt,lead:ld,inventario:inventario(l,txt),privado:{nombre:window.sinNombre&&sinNombre(l)?'':String(l.nombre||''),telefonos:[l.telefono,l.telefono2,l.whatsapp].filter(Boolean)}};
}
function salida(l,s){
  if(s.error)return '<div class="ia-e" role="alert">'+esc(s.error)+'</div>';
  var r=s.r;if(!r)return '';
  var N=nuevos(l,r);
  return (r.resumen?'<p class="ia-r">'+esc(r.resumen)+'</p>':'')+
    (r.siguiente?'<p class="ia-s"><b>Ahora:</b> '+esc(r.siguiente)+'</p>':'')+
    (r.respuesta?'<label for="iaMsg">Respuesta para el cliente</label><textarea id="iaMsg" rows="6">'+esc(s.msg)+'</textarea>'+(r.aviso?'<div class="ia-e">'+esc(r.aviso)+'</div>':'')+
      '<div class="acts"><button type="button" class="btn s" data-copy="iaMsg">'+svg('copy')+'Copiar respuesta</button></div>':'')+
    (N.length?'<div class="ia-d"><b>Datos que dio el cliente</b>'+N.map(function(c){var a=limp(l[c[0]]);
      return '<label class="ia-f"><input type="checkbox" data-iak="'+c[0]+'"'+(s.no&&s.no[c[0]]?'':' checked')+'><span>'+c[1]+': <b>'+esc(valor(c[0],r.datos[c[0]]))+'</b>'+(a?' <small>antes: '+esc(valor(c[0],a))+'</small>':'')+'</span></label>'}).join('')+
      '<div class="acts"><button type="button" class="btn p s" id="iaSave">Guardar en el lead</button></div></div>':'')+
    '<details class="ia-v"><summary>Ver lo que se envió</summary><pre>'+esc(r.enviado)+'</pre></details>';
}
window.iaHtml=function(l){
  var s=est(l.id),abre=lsGet('ia_abre')==='1';
  return '<section class="sec pf ia" id="iaSec"><details'+(abre?' open':'')+'><summary><h3>'+svgi('note')+'Asistente</h3></summary>'+
    '<label for="iaTxt">Lo que te contestó el cliente <span class="user">(opcional)</span></label><textarea id="iaTxt" rows="3" maxlength="3000" placeholder="Pega aquí su mensaje">'+esc(s.txt)+'</textarea>'+
    '<div class="acts"><button type="button" class="btn p s" id="iaBtn"'+(s.va?' disabled':'')+'>'+(s.va?'Preparando…':'Preparar respuesta')+'</button></div>'+
    '<p class="user ia-n">Usa Gemini. Se quitan el nombre, los teléfonos y los correos del cliente; no pegues otros datos privados.</p>'+
    '<div id="iaOut" aria-live="polite">'+salida(l,s)+'</div></details></section>';
};
function pinta(id){var l=byId(id),o=$('iaOut'),b=$('iaBtn');if(S.cur!==id||!l||!o)return;var s=est(id);o.innerHTML=salida(l,s);if(b){b.disabled=!!s.va;b.textContent=s.va?'Preparando…':'Preparar respuesta'}}
function preparar(){
  var id=S.cur,l=byId(id),s=est(id);if(!l||s.va)return;
  s.txt=$('iaTxt').value;s.va=1;s.error='';s.r=null;s.no={};pinta(id);
  Promise.resolve(window.Inv&&Inv.cargar()).catch(function(){}).then(function(){return window.api.asistente(pedido(l,s.txt.trim()))}).then(function(r){
    s.r=r;s.msg=r.respuesta?waTexto(r.respuesta,byId(id)||l):'';
  }).catch(function(e){s.error=(e&&e.message)||'El asistente falló. Intenta de nuevo'}).then(function(){s.va=0;pinta(id)});
}
$('dBody').addEventListener('click',function(e){
  var b=e.target.closest('#iaBtn,#iaSave');if(!b)return;
  if(b.id==='iaBtn')return preparar();
  var id=S.cur,l=byId(id),s=est(id),p={};if(!l||!s.r)return;
  nuevos(l,s.r).forEach(function(c){if(!(s.no&&s.no[c[0]]))p[c[0]]=s.r.datos[c[0]]});
  if(!Object.keys(p).length){toast('Marca al menos un dato');return}
  b.disabled=true;saveLead(id,p,true).then(function(ok){if(!ok&&$('iaSave'))$('iaSave').disabled=false});
});
$('dBody').addEventListener('input',function(e){
  var t=e.target,s=S.cur&&est(S.cur);if(!s)return;
  if(t.id==='iaTxt')s.txt=t.value;else if(t.id==='iaMsg')s.msg=t.value;
  else if(t.dataset&&t.dataset.iak){s.no=s.no||{};s.no[t.dataset.iak]=!t.checked}
});
$('dBody').addEventListener('toggle',function(e){if(e.target.parentNode&&e.target.parentNode.id==='iaSec')lsSet('ia_abre',e.target.open?'1':'')},true);
})();
