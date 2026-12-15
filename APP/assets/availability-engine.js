(function(root){
  const norm=s=>String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  function violations(model,items){
    const names=Object.fromEntries(model.ingredients.map(r=>[r.id,r.name]));
    const bad=new Map();
    const consume=(ids,product)=>ids.forEach(id=>{if(model.states[id]?.available===false)bad.set(product+'|'+id,{id,product,ingredient:names[id]||id});});
    const select=(raw,product)=>consume(model.selections[norm(raw)]||[],product);
    for(const item of items){
      const key=item.categoryId+'/'+item.productId;
      const defs=model.recipes[key];
      if(!defs)throw Error('El producto ya no está en el catálogo. Actualiza la página.');
      const product=item.productName||key;
      const units=item.units?.length?item.units:[{components:[]}];
      for(const unit of units)defs.forEach((def,index)=>{
        const chosen=unit.components?.[index]||{},removed=chosen.removed||[];
        def.entries.forEach(entry=>{
          if(entry.remove && removed.includes(entry.remove))return;
          if(entry.mayo && chosen.mayoChoice)return;
          consume(entry.ids,product);
        });
        if(def.meat && !removed.includes('Carne'))select(chosen.meatChoice,product);
        if(def.mayo && !removed.includes('Mayonesa') && chosen.mayoChoice!=='Sin Mayo'){
          consume(['mayonesa'],product);select(chosen.mayoChoice,product);
        }
        select(chosen.extraMeatChoice,product);
        (chosen.baseAddOns||[]).forEach(a=>select(typeof a==='object'?a.name:a,product));
        (chosen.extraAddOns||[]).forEach(a=>{if(typeof a!=='object'||(a.quantity??1)>0)select(typeof a==='object'?a.name:a,product);});
      });
    }
    return [...bad.values()];
  }
  const engine={norm,violations};
  if(typeof module!=='undefined')module.exports=engine;else root.AvailabilityEngine=engine;
})(globalThis);
