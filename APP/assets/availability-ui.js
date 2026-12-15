(() => {
  let model=null, lastError='', loading=false;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button=document.createElement('button');button.type='button';button.className='ghost small';button.id='availabilityBtn';button.textContent='Disponibilidad';
  document.querySelector('.topbar-actions').prepend(button);
  const dialog=document.createElement('dialog');dialog.id='availabilityDialog';dialog.className='availability-dialog';
  dialog.innerHTML='<div class="availability-head"><h2>Disponibilidad</h2><button type="button" class="ghost" id="availabilityClose">Cerrar</button></div><p>Marca lo que se agotó. Caja avisará y bloqueará pedidos que lo incluyan. Los cambios permanecen hasta reponerlos.</p><p class="availability-note">Mix de carnes agotado significa que no queda ninguna de las tres carnes para pichangas y chorrillanas. Quitar solo una o dos no resuelve el faltante. Las opciones “Sin Carne Vacuno”, “Sin Carne Cerdo” y “Sin Ave” se conservan.</p><label>Buscar ingrediente o bebida<input id="availabilitySearch" type="search" placeholder="Ej. papas, mix, churrasco"></label><label class="availability-filter"><input type="checkbox" id="availabilityOnly"> Mostrar solo agotados</label><p id="availabilityStatus" role="status"></p><div id="availabilityList"></div>';
  document.body.append(dialog);
  const warning=document.createElement('div');warning.id='availabilityCartWarning';warning.className='availability-warning';warning.setAttribute('role','alert');warning.hidden=true;
  document.querySelector('#cartList').before(warning);
  const customWarning=document.createElement('div');customWarning.id='availabilityCustomWarning';customWarning.className='availability-warning';customWarning.setAttribute('role','alert');customWarning.hidden=true;
  document.querySelector('#unitCustomizations').before(customWarning);
  function check(items){if(!model)throw Error('No se pudo verificar la disponibilidad. Revisa la conexión y vuelve a intentar.');return AvailabilityEngine.violations(model,items);}
  const describe=bad=>[...new Set(bad.map(b=>b.product+' → '+b.ingredient))].join('; ');
  function paintWarnings(){
    try{const bad=check(state.cart);warning.hidden=!bad.length;warning.textContent='Agotado: '+describe(bad)+'. Quita o reemplaza esos ingredientes antes de cobrar.';}catch(e){warning.hidden=false;warning.textContent=e.message;}
    if(document.querySelector('#customizeDialog').open && state.selectedProduct){
      const {category,item}=state.selectedProduct;
      try {const bad=check([{categoryId:category.id,productId:item.id,productName:item.name,units:collectUnits()}]);customWarning.hidden=!bad.length;customWarning.textContent='Agotado: '+describe(bad)+'. Puedes quitarlo si la receta ofrece esa opción.';}catch(e){customWarning.hidden=false;customWarning.textContent=e.message;}
    }
  }
  function renderList(){
    const search=AvailabilityEngine.norm(document.querySelector('#availabilitySearch').value);
    const only=document.querySelector('#availabilityOnly').checked;
    document.querySelector('#availabilityStatus').textContent=lastError||'Se actualiza también en Caja y Cocina cada 5 segundos.';
    if(!model)return;
    const mixOut=model.states['mix-de-carnes']?.available===false;
    const inherited=r=>mixOut && ['vacuno-del-mix','cerdo-del-mix','ave-del-mix'].includes(r.id);
    const rows=model.ingredients.filter(r=>(!only||model.states[r.id]?.available===false||inherited(r))&&r.aliases.some(a=>a.includes(search))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
    document.querySelector('#availabilityList').innerHTML=rows.map(r=>{
      const available=model.states[r.id]?.available!==false;
      const status=inherited(r)?'Agotado por Mix de carnes':available?'Disponible':'Agotado';
      return `<div class="availability-row"><div><strong>${esc(r.name)}</strong><small>${status}</small></div><button type="button" class="${available?'ghost':'primary'} small" data-ingredient="${esc(r.id)}" data-available="${available?'false':'true'}">${available?'Marcar agotado':'Reponer'}${inherited(r)?' individual':''}</button></div>`;
    }).join('')||'<p>No hay ingredientes que coincidan.</p>';
  }
  async function refresh(){
    if(loading)return;loading=true;
    try {model=await api('availability.php');lastError='';button.textContent='Disponibilidad ('+model.ingredients.filter(r=>model.states[r.id]?.available===false).length+' agotados)';}
    catch(e){model=null;lastError='No se pudo consultar la disponibilidad.';button.textContent='Disponibilidad: sin conexión';}
    finally{loading=false;paintWarnings();if(dialog.open)renderList();}
  }
  window.Availability={
    assertItems(items){const bad=check(items);if(bad.length)throw Error('Ingredientes agotados: '+describe(bad));},
    async assertFresh(items){const result=await api('availability.php',{method:'POST',body:{action:'check',items}});if(result.violations.length)throw Error('Ingredientes agotados: '+describe(result.violations));},
    refresh
  };
  button.onclick=async()=>{dialog.showModal();renderList();await refresh();};
  document.querySelector('#availabilityClose').onclick=()=>dialog.close();
  document.querySelector('#availabilitySearch').oninput=renderList;
  document.querySelector('#availabilityOnly').onchange=renderList;
  dialog.addEventListener('click',async event=>{
    const b=event.target.closest('[data-ingredient]');if(!b)return;
    const ingredient=model.ingredients.find(r=>r.id===b.dataset.ingredient);
    const available=b.dataset.available==='true';
    if(!confirm(`${available?'Reponer':'Marcar agotado'}: ${ingredient.name}?`))return;
    b.disabled=true;
    try {model=await api('availability.php',{method:'POST',body:{action:'set',ids:[ingredient.id],available}});lastError='';await refresh();}
    catch(e){lastError=e.message;renderList();}
  });
  document.addEventListener('change',()=>setTimeout(paintWarnings,0));
  document.addEventListener('click',()=>setTimeout(paintWarnings,0));
  new MutationObserver(()=>paintWarnings()).observe(document.querySelector('#cartList'),{childList:true});
  refresh();setInterval(refresh,5000);
})();
