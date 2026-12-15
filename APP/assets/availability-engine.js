(function(root){
  const norm=s=>String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  function violations(model,items){
    const names=Object.fromEntries(model.ingredients.map(r=>[r.id,r.name])),needs={},products={};
    const consume=(ids,product,amount=1)=>ids.forEach(id=>{if(!id)return;needs[id]=(needs[id]||0)+Math.max(1,amount);products[id]=products[id]||product;});
    const select=(raw,product,amount=1)=>consume(model.selections[norm(raw)]||[],product,amount);
    for(const item of items){
      const key=(item.categoryId||'')+'/'+(item.productId||''),defs=model.recipes[key];
      if(!defs)throw Error('El producto ya no está en el catálogo. Actualiza la página.');
      const product=item.productName||key,units=item.units?.length?item.units:[{components:[]}];
      for(const unit of units)defs.forEach((def,index)=>{const chosen=unit.components?.[index]||{},removed=chosen.removed||[];def.entries.forEach(entry=>{if(entry.remove&&removed.includes(entry.remove))return;if(entry.mayo&&chosen.mayoChoice)return;consume(entry.ids,product);});if(def.meat&&!removed.includes('Carne'))select(chosen.meatChoice,product);if(def.mayo&&!removed.includes('Mayonesa')&&chosen.mayoChoice!=='Sin Mayo'){consume(['mayonesa'],product);select(chosen.mayoChoice,product);}select(chosen.extraMeatChoice,product);(chosen.baseAddOns||[]).forEach(a=>select(typeof a==='object'?a.name:a,product));(chosen.extraAddOns||[]).forEach(a=>{a=typeof a==='object'?a:{name:a,quantity:1};select(a.name,product,Math.max(1,Number(a.quantity||1)));});});
    }
    return Object.entries(needs).filter(([id,required])=>{const st=model.states[id]||{controlled:false,available:true,quantity:null};return st.controlled&&(!st.available||Number(st.quantity||0)<required);}).map(([id,required])=>{const st=model.states[id]||{};return{id,product:products[id]||id,ingredient:names[id]||id,required,available:Number(st.quantity||0)};});
  }
  const engine={norm,violations};if(typeof module!=='undefined')module.exports=engine;else root.AvailabilityEngine=engine;
})(globalThis);
