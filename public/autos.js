// Inventario para el cliente: una tarjeta por versión (los nuevos iguales van juntos) o por unidad (usados), con sus fotos y un mensaje de especificaciones listo para pegar.
// Usa la misma lectura diaria del website (inventario.js). El mensaje nunca lleva precio, VIN ni el enlace de la ficha, porque esa página enseña el precio.
(function(){
var st={q:'',con:'todos',mk:''},T=[],pos={};
var CEL=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'');
function real(u){return /^https:\/\/assets\.dealerappcenter\.com\//.test(u)}
// las del dealer se piden directo; las de catálogo pasan por /api/foto porque su sitio no deja copiarlas
function foto(u){return real(u)?u:'/api/foto?u='+encodeURIComponent(u)}
// en la tarjeta va la copia pequeña que hace el website del dealer (unos 80 KB; las originales llegan a 6 MB y traban el scroll); si falla, la original
function mini(u){return real(u)?'https://www.beboymike.com/_next/image?url='+encodeURIComponent(u)+'&w=640&q=75':foto(u)}
/** Unidades → tarjetas. En los nuevos iguales cada dato sale de la primera unidad que lo tenga, y las fotos de la que tenga fotos propias. */
function tarjetas(us){
  var g={},o=[];
  us.forEach(function(x){var k=x.n?[Inv.norm(Inv.nom(x)),Inv.norm(x.t)].join('|'):x.v;if(!g[k]){g[k]={k:k,u:[]};o.push(g[k])}g[k].u.push(x)});
  o.forEach(function(c){
    var x=c.x=Object.assign({},c.u[0]);
    ['mo','co','tc','tr','ca','pu','mc','mh'].forEach(function(f){c.u.some(function(y){if(y[f]){x[f]=y[f];return true}})});
    var cs=c.u.map(function(y){return y.c});c.cs=cs.every(Boolean)?cs.filter(function(y,i){return cs.indexOf(y)===i}):[]; // si a alguna le falta el color, no se afirma ninguno
    var f=c.u.filter(function(y){return (y.f||[]).some(real)})[0]||c.u.filter(function(y){return (y.f||[]).length})[0];
    c.f=f?f.f.slice():[];
  });
  return o.sort(function(a,b){a=a.x;b=b.x;return (b.n?1:0)-(a.n?1:0)||Inv.nom(a,1).localeCompare(Inv.nom(b,1))||(b.y||0)-(a.y||0)||String(a.t).localeCompare(String(b.t))||(a.mi||0)-(b.mi||0)});
}
function titulo(c){var x=c.x;return [x.mk,x.m,x.t,x.y].filter(Boolean).join(' ')}
function datos(c){
  var x=c.x,d=[];function p(a,b){if(b)d.push([a,b])}
  p('Condición',x.n?'Nuevo':'Usado');
  if(!x.n&&x.mi)p('Millaje',x.mi.toLocaleString('en-US')+' millas');
  p('Tipo',x.ca);p('Motor',x.mo);p('Combustible',x.co);p('Transmisión',x.tr);p('Tracción',x.tc);
  p('Consumo',x.mc&&x.mh?x.mc+' MPG ciudad / '+x.mh+' MPG autopista':'');p('Puertas',x.pu);
  p(c.cs.length>1?'Colores':'Color',c.cs.join(', '));
  return d;
}
function mensaje(c){return '🚗 *'+titulo(c)+'*\n\n'+datos(c).map(function(d){return '• '+d[0]+': '+d[1]}).join('\n')+'\n\n¿Te gustaría verlo en persona? Estamos en Toa Baja. ¿Qué día te queda mejor?'}
function fotoHtml(c){
  var n=c.f.length,i=pos[c.k]||0,u=c.f[i];if(!n)return '<span class="sf">Sin foto en el website</span>';
  return '<img loading="lazy" decoding="async" alt="'+esc(titulo(c)+(n>1?', foto '+(i+1):''))+'"'+(real(u)?' data-o="'+esc(u)+'"':' class="cat"')+' src="'+esc(mini(u))+'">'+
    (real(u)?'':'<small>Foto de catálogo</small>')+(n>1?'<button type="button" data-auf="-1" aria-label="Foto anterior">‹</button><button type="button" data-auf="1" aria-label="Foto siguiente">›</button><small class="n">'+(i+1)+' de '+n+'</small>':'');
}
function carta(c,i){
  return '<article class="au" data-au="'+i+'"><div class="au-p">'+fotoHtml(c)+'</div><div class="au-b"><h3>'+esc(titulo(c))+'</h3>'+
    '<div class="au-c"><span class="chip">'+(c.x.n?'Nuevo':'Usado')+'</span>'+(c.x.n?c.u.length+(c.u.length===1?' unidad':' unidades'):c.x.mi?c.x.mi.toLocaleString('en-US')+' millas':'')+'</div>'+
    '<dl class="au-d">'+datos(c).filter(function(d){return d[0]!=='Condición'&&d[0]!=='Millaje'}).map(function(d){return '<dt>'+esc(d[0])+'</dt><dd>'+esc(d[1])+'</dd>'}).join('')+'</dl>'+
    '<details><summary>Ver el mensaje</summary><div class="au-m">'+esc(mensaje(c))+'</div></details>'+
    '<div class="au-a"><button type="button" class="btn p" data-auc="msg">'+svg('copy')+'Copiar mensaje</button>'+(c.f.length?'<button type="button" class="btn" data-auc="foto">'+(CEL&&navigator.share?'Compartir fotos':'Copiar foto')+'</button>':'')+'</div></div></article>';
}
function pinta(){
  var d=Inv.datos(),g=$('auG'),inf=$('auI');if(!g)return;
  if(!d){inf.innerHTML='';g.innerHTML='<p class="kb-warn">'+(Inv.falla()?'No se pudo leer el inventario del website ('+esc(Inv.falla())+'). <button type="button" class="btn s" data-auya>Intentar de nuevo</button>':'Leyendo el inventario del website…')+'</p>';return}
  var mks=d.u.map(function(x){return x.mk}).filter(function(x,i,a){return x&&a.indexOf(x)===i}).sort();
  $('auMk').innerHTML='<option value="">Todas las marcas</option>'+mks.map(function(m){return '<option'+(st.mk===m?' selected':'')+'>'+esc(m)+'</option>'}).join('');
  var nn=d.u.filter(function(x){return x.n}).length,C={todos:d.u.length,nuevos:nn,usados:d.u.length-nn};
  $('auP').innerHTML=[['todos','Todos'],['nuevos','Nuevos'],['usados','Usados']].map(function(o){return '<button type="button" class="pill'+(st.con===o[0]?' on':'')+'" data-aun="'+o[0]+'">'+o[1]+' ('+C[o[0]]+')</button>'}).join('');
  var q=Inv.norm(st.q).split(' ').filter(Boolean);
  T=tarjetas(d.u.filter(function(x){
    if(st.con==='nuevos'&&!x.n||st.con==='usados'&&x.n||st.mk&&x.mk!==st.mk)return false;
    var t=Inv.norm([x.mk,x.m,x.t,x.y,x.c,x.v,x.ca,x.co].join(' '));return q.every(function(w){return t.indexOf(w)!==-1})}));
  var nv=T.reduce(function(a,c){return a+c.u.length},0);
  inf.innerHTML='<span><b>'+nv+(nv===1?' vehículo':' vehículos')+'</b>'+(T.length<nv?' en '+T.length+(T.length===1?' tarjeta':' tarjetas')+' (los nuevos iguales van juntos)':'')+'</span><span class="user">Leído del website: '+esc(Inv.cuando())+'</span><button type="button" class="btn s" data-auya>Actualizar</button>'+
    (Inv.falla()?'<p class="kb-warn">No se pudo leer el website ahora ('+esc(Inv.falla())+'). Esta es la última lista guardada.</p>':d.parcial?'<p class="kb-warn">El website no respondió completo: pueden faltar unidades.</p>':'');
  g.innerHTML=T.map(carta).join('')||'<p>Nada coincide con la búsqueda.</p>';
}
function trae(ya){return Inv.cargar(ya,true).then(pinta)}
function blob(u){return fetch(foto(u)).then(function(r){if(!r.ok)throw new Error('foto');return r.blob()})}
// el portapapeles solo acepta PNG; a 1600 px de ancho basta para el chat
function png(b){return createImageBitmap(b).then(function(m){var c=document.createElement('canvas'),k=Math.min(1,1600/m.width);c.width=Math.round(m.width*k);c.height=Math.round(m.height*k);c.getContext('2d').drawImage(m,0,0,c.width,c.height);return new Promise(function(ok,no){c.toBlob(function(x){x?ok(x):no(new Error('png'))},'image/png')})})}
function copiaFoto(c){
  if(!navigator.clipboard||!window.ClipboardItem)return Promise.reject(new Error('navegador'));
  return navigator.clipboard.write([new ClipboardItem({'image/png':blob(c.f[pos[c.k]||0]).then(png)})]);
}
// las fotos se bajan al primer toque; si el celular pide otro toque para abrir «Compartir», ya están listas
function comparte(c){
  var ls=c.fs?Promise.resolve(c.fs):Promise.all(c.f.map(function(u,i){return blob(u).then(function(b){return new File([b],'foto-'+(i+1)+(b.type==='image/png'?'.png':b.type==='image/webp'?'.webp':'.jpg'),{type:b.type})})}));
  return ls.then(function(a){c.fs=a;if(navigator.canShare&&!navigator.canShare({files:a}))throw new Error('navegador');return navigator.share({files:a})});
}
window.renderAutos=function(){
  var el=$('v-autos');
  if(!el.dataset.ready){
    el.dataset.ready='1';
    el.innerHTML='<div class="au-f"><input type="search" id="auQ" placeholder="Buscar modelo, versión, año o color" aria-label="Buscar en el inventario"><select id="auMk" aria-label="Marca"></select><div class="pills" id="auP"></div></div><div class="au-i" id="auI"></div><div class="au-g" id="auG"></div>';
    $('auQ').addEventListener('input',function(){st.q=this.value;pinta()});
    $('auMk').addEventListener('change',function(){st.mk=this.value;pinta()});
    el.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;var d=b.dataset;
      if(d.aun){st.con=d.aun;pinta();return}
      if(d.auya!==undefined){b.disabled=true;b.textContent='Leyendo…';trae(true);return}
      var a=b.closest('[data-au]'),c=a&&T[+a.dataset.au];if(!c)return;
      if(d.auf){var n=c.f.length;pos[c.k]=((pos[c.k]||0)+ +d.auf+n)%n;a.querySelector('.au-p').innerHTML=fotoHtml(c);a.querySelector('[data-auf="'+d.auf+'"]').focus();return}
      if(d.auc==='msg'){copyTxt(mensaje(c),'Mensaje copiado: '+Inv.nom(c.x));return}
      if(d.auc==='foto'){
        var sh=CEL&&navigator.share;b.disabled=true;
        (sh?comparte(c):copiaFoto(c)).then(function(){if(!sh)toast('Foto copiada: pégala en el chat')}).catch(function(x){
          if(x&&x.name==='AbortError')return;
          toast(sh&&x&&x.name==='NotAllowedError'?'Fotos listas: toca «Compartir fotos» otra vez':x&&x.message==='navegador'?'Este navegador no deja copiar fotos':'No se pudo traer la foto')}).then(function(){b.disabled=false});
      }
    });
    el.addEventListener('error',function(e){var m=e.target;if(m.tagName!=='IMG')return;if(m.dataset.o){m.src=m.dataset.o;m.removeAttribute('data-o')}else m.outerHTML='<span class="sf">La foto no cargó</span>'},true);
  }
  pinta();trae();
};
/* abre el inventario ya buscando un modelo (desde la ficha del lead) */
window.abrirInventario=function(q){st={q:q||'',con:'todos',mk:''};S.view='autos';render();$('auQ').value=st.q};
window.Autos={tarjetas:tarjetas,mensaje:mensaje};
})();
