// Guía de llamada: guion, preguntas, objeciones, inventario y datos internos.
// El contenido vive en Firestore (kb/guia), detrás del login, y no en el código público.
// Todo es de uso interno de Jarod. Precios, tasa y financiamiento NO se le dan al cliente por teléfono.
(function(){
var KB_FECHA_INV='',INV=[],GUION=[],PREGUNTAS=[],OBJ=[],WA=[],DATOS=[],loaded=false;
function setKB(k){KB_FECHA_INV=k.fechaInv||'';INV=k.inv||[];GUION=k.guion||[];PREGUNTAS=k.preguntas||[];OBJ=k.obj||[];WA=k.wa||[];DATOS=k.datos||[];loaded=true}
var TABS=[['guion','Llamada'],['preg','Preguntas'],['obj','Objeciones'],['wa','WhatsApp'],['inv','Inventario'],['datos','Datos internos']];
var st={tab:'guion',q:'',nombre:'',veh:'',inv:'todos'};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function fill(t){return t.replace(/\[NOMBRE\]/g,st.nombre||'[NOMBRE]').replace(/\[VEHÍCULO\]/g,st.veh||'[VEHÍCULO]')}
function match(a){var q=st.q.toLowerCase();return !q||a.join(' ').toLowerCase().indexOf(q)>=0}
function card(t,b,copy){return '<div class="kb-c"><b>'+esc(t)+'</b>'+(copy?' <button class="btn kb-cp">Copiar</button>':'')+'<div class="kb-t">'+esc(fill(b)).replace(/\n/g,'<br>')+'</div></div>'}
function money(n){return '$'+n.toLocaleString('en-US')}
function body(){
  if(st.tab==='guion')return GUION.filter(match).map(function(x){return card(x[0],x[1])}).join('');
  if(st.tab==='preg')return PREGUNTAS.filter(match).map(function(x){return card(x[0],'• '+x[1].split('|').join('\n• '))}).join('');
  if(st.tab==='obj')return OBJ.filter(match).map(function(x){return card('“'+x[0]+'”',x[1])}).join('');
  if(st.tab==='wa')return WA.filter(match).map(function(x){return card(x[0],x[1],true)}).join('');
  if(st.tab==='datos')return '<p class="kb-warn">Uso interno. No se le dice al cliente.</p>'+DATOS.filter(match).map(function(x){return card(x[0],x[1])}).join('');
  return inventario();
}
/* Inventario: lo que hay hoy en el website. Si todavía no se ha podido leer, sale la lista vieja que se cargó con la guía. */
function inventario(){
  var d=window.Inv&&Inv.datos();if(!d)return invViejo();
  var c={todos:d.u.length,nuevos:d.u.filter(function(x){return x.n}).length};c.usados=c.todos-c.nuevos;
  var q=Inv.norm(st.q).split(' ').filter(Boolean);
  var u=d.u.filter(function(x){if(st.inv==='nuevos'&&!x.n||st.inv==='usados'&&x.n)return false;var t=Inv.norm([x.mk,x.m,x.t,x.y,x.c,x.v,x.s].join(' '));return q.every(function(w){return t.indexOf(w)!==-1})});
  var G=Inv.grupos(u),pr=function(g){var p=g.u.map(function(x){return x.p}).filter(Boolean).sort(function(a,b){return a-b});return !p.length?'<span class="dim">Sin precio</span>':money(p[0])+(p[p.length-1]!==p[0]?' a '+money(p[p.length-1]):'')};
  return '<div class="inv-top"><div class="pills">'+[['todos','Todos'],['nuevos','Nuevos'],['usados','Usados']].map(function(o){return '<button type="button" class="pill'+(st.inv===o[0]?' on':'')+'" data-invf="'+o[0]+'">'+o[1]+' ('+c[o[0]]+')</button>'}).join('')+'</div>'+
    '<span class="user">Leído del website: '+esc(Inv.cuando())+'</span><button type="button" class="btn s" data-invya>Actualizar</button></div>'+
    (Inv.falla()?'<p class="kb-warn">No se pudo leer el website ahora ('+esc(Inv.falla())+'). Esta es la última lista guardada.</p>':d.parcial?'<p class="kb-warn">El website no respondió completo: pueden faltar unidades.</p>':'')+
    '<p class="user">El website se lee solo una vez al día (desde las 4:00 am). Precios para uso interno: no se dan por teléfono.</p>'+
    (G.length?'<div class="tw"><table class="kb-tb inv-t"><thead><tr><th>Modelo</th><th>Año</th><th>Precio web</th><th>Unidades</th><th>Detalle</th></tr></thead><tbody>'+G.map(function(g){
      return '<tr><td><b>'+esc(Inv.nom(g.x,1))+'</b><small>'+(g.x.n?'Nuevo':'Usado')+'</small></td><td>'+(g.x.y||'—')+'</td><td>'+pr(g)+'</td><td>'+g.u.length+'<i> '+(g.u.length===1?'unidad':'unidades')+'</i></td><td><details'+(q.length&&G.length<4?' open':'')+'><summary>'+(g.u.length===1?'Ver unidad':'Ver las '+g.u.length)+'</summary>'+g.u.sort(function(a,b){return (a.p||1e9)-(b.p||1e9)}).map(function(x){
        return '<div class="inv-u">'+[x.t,x.c,x.mi!=null&&!x.n?x.mi.toLocaleString('en-US')+' millas':'',x.p&&g.u.length>1?money(x.p):'',x.v?'VIN '+x.v:'',x.s?'Stock '+x.s:''].filter(Boolean).map(esc).join(' · ')+(/^https:\/\//.test(x.u||'')?' <a href="'+esc(x.u)+'" target="_blank" rel="noopener">Ver en el website</a>':'')+'</div>'}).join('')+'</details></td></tr>'}).join('')+'</tbody></table></div>':'<p>Nada coincide con la búsqueda.</p>');
}
function invViejo(){
  var r=INV.filter(function(u){return match([u.m,u.y,String(u.p)].concat(u.vin))});
  var tot=r.reduce(function(s,u){return s+u.n},0);
  if(!INV.length)return '<p class="kb-warn">'+(window.Inv&&Inv.falla()?'No se pudo leer el inventario del website ('+esc(Inv.falla())+').':'Leyendo el inventario del website…')+' <button type="button" class="btn s" data-invya>Intentar de nuevo</button></p>';
  return '<p class="kb-warn">Precios de referencia interna, leídos el '+KB_FECHA_INV+'. No se dan por teléfono. '+tot+' unidades nuevas.</p><table class="kb-tb"><tr><th>Modelo</th><th>Año</th><th>Precio web</th><th>Unid.</th><th>VIN</th></tr>'+
    r.map(function(u){return '<tr><td>'+esc(u.m)+'</td><td>'+u.y+'</td><td>'+money(u.p)+'</td><td>'+u.n+'</td><td class="kb-vin">'+u.vin.join(' ')+'</td></tr>'}).join('')+'</table>';
}
window.renderGuia=function(){
  var el=document.getElementById('v-guia');
  if(!el.dataset.ready){
    el.dataset.ready='1';
    el.innerHTML='<div class="kb-top"><div class="kb-tabs">'+TABS.map(function(t){return '<button data-kb="'+t[0]+'">'+t[1]+'</button>'}).join('')+'</div>'+
      '<label class="btn">Cargar contenido<input type="file" id="kbFile" accept=".json" class="hide"></label><input id="kbQ" placeholder="Buscar (ej. mensualidad, crédito, Eclipse)"><input id="kbN" placeholder="Nombre del cliente"><input id="kbV" placeholder="Vehículo de interés"></div><div id="kbBody"></div>';
    el.addEventListener('click',function(e){
      var k=e.target.dataset.kb;if(k){st.tab=k;draw();if(k==='inv')traeInv();return}
      if(e.target.dataset.invf){st.inv=e.target.dataset.invf;draw();return}
      if(e.target.dataset.invya!==undefined){e.target.disabled=true;e.target.textContent='Leyendo…';traeInv(true);return}
      if(e.target.classList.contains('kb-cp')){var t=e.target.parentNode.querySelector('.kb-t').innerText;navigator.clipboard.writeText(t);e.target.textContent='Copiado'}
    });
    document.getElementById('kbFile').addEventListener('change',function(e){var f=e.target.files[0];if(!f)return;f.text().then(function(t){var k=JSON.parse(t);return window.kbSave(k).then(function(){setKB(k);draw();alert('Contenido de la guía guardado')})}).catch(function(err){alert('No se pudo cargar: '+err.message)})});
    [['kbQ','q'],['kbN','nombre'],['kbV','veh']].forEach(function(p){document.getElementById(p[0]).addEventListener('input',function(e){st[p[1]]=e.target.value.trim();draw()})});
  }
  if(loaded)return draw();
  document.getElementById('kbBody').innerHTML='<p>Cargando…</p>';
  window.kbLoad().then(function(k){if(k)setKB(k);draw()}).catch(function(err){document.getElementById('kbBody').innerHTML='<p>No se pudo leer la guía: '+esc(err.message)+'</p>'});
};
function traeInv(ya){if(window.Inv)Inv.cargar(ya,true).then(function(){if(st.tab==='inv')draw()})}
/* abre Guía → Inventario ya buscando un modelo (desde la ficha del lead) */
window.abrirInventario=function(q){st.tab='inv';st.q=q||'';st.inv='todos';S.view='guia';render();var i=document.getElementById('kbQ');if(i)i.value=st.q;draw();traeInv()};
function draw(){
  document.querySelectorAll('#v-guia [data-kb]').forEach(function(b){b.classList.toggle('on',b.dataset.kb===st.tab)});
  var iv=st.tab==='inv',kq=document.getElementById('kbQ');document.querySelector('#v-guia .kb-top').classList.toggle('iv',iv);kq.placeholder=iv?'Buscar modelo, año, color o VIN':'Buscar (ej. mensualidad, crédito, Eclipse)';
  if(iv){document.getElementById('kbBody').innerHTML=inventario();return}
  document.getElementById('kbBody').innerHTML=!loaded||!GUION.length?'<p>La guía está vacía. Pulsa Cargar contenido y elige el archivo guia-contenido.json.</p>':(body()||'<p>Nada coincide con la búsqueda.</p>');
}
})();
