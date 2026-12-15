<?php
// Availability is independent of recipes: never rewrite the sales catalogue.
function av_norm(string $s): string {
    $s = strtr(mb_strtolower(trim($s), 'UTF-8'), ['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ñ'=>'n']);
    return trim(preg_replace('/[^a-z0-9]+/', ' ', $s));
}
function av_catalog(PDO $pdo): array {
    $catalog = setting_get($pdo, 'catalog', []);
    $catalog['meats'] = $pdo->query('SELECT id,name FROM meats WHERE active=1 ORDER BY sort_order,name')->fetchAll();
    return $catalog;
}
function av_model(array $catalog): array {
    $registry = []; $aliases = [];
    $add = function(string $name, array $other = []) use (&$registry, &$aliases): string {
        $id = str_replace(' ', '-', av_norm($name));
        if (!isset($registry[$id])) $registry[$id] = ['id'=>$id,'name'=>$name,'aliases'=>[]];
        foreach (array_merge([$name], $other) as $alias) {
            $key = av_norm($alias); $aliases[$key] = $id;
            if (!in_array($key, $registry[$id]['aliases'], true)) $registry[$id]['aliases'][] = $key;
        }
        return $id;
    };
    $add('Papas', ['Papa','Papas Fritas']); $add('Vienesas', ['Vienesa']);
    $add('Queso', ['Queso Fundido']); $add('Champiñón', ['Champinon']);
    $add('Morrón', ['Morron','Morrón Salteado']); $add('Ají Verde', ['Aji Verde Picado']);
    $add('Pepinillo', ['Pickle']); $add('Nugget de Pollo', ['Nuggets']);
    $add('Huevo'); $add('Huevo Cocido'); $add('Huevo Frito', ['Huevos Fritos']);
    $add('Mayonesa'); $add('Mayo Casera'); $add('Mayo Fabrica', ['Mayo Fábrica']);
    $add('Mechada Vacuno', ['Carne Mechada']); $add('Churrasco Vacuno');
    $add('Mechada Ave', ['Ave Mechado']); $add('Churrasco Ave', ['Ave Churrasco']);
    $add('Churrasco Lomo'); $add('Mix de carnes', ['Mix de carne','Mix']);
    $add('Pan de completos', ['Pan completo','Pan de completo','Panes de completos','Panes completos']);
    $add('Pan de sándwich', ['Pan sandwich','Panes de sandwich','Pan de sandwiches','Panes de sandwiches']);
    $add('Vacuno del mix', ['Vacuno para pichangas','Vacuno para chorrillanas']);
    $add('Cerdo del mix', ['Carne Cerdo','Cerdo para pichangas','Cerdo para chorrillanas']);
    $add('Ave del mix', ['Ave para pichangas','Ave para chorrillanas']);
    $resolve = function(string $raw, string $category) use (&$aliases, $add): array {
        $key = av_norm($raw);
        if ($key === 'carne') return []; // Consumed meat comes from the selected option.
        if ($key === 'pan' && str_starts_with($category,'completos-')) return [$add('Pan de completos')];
        if ($key === 'pan' && $category==='sandwich') return [$add('Pan de sándwich')];
        if (in_array($category, ['pichangas','chorrillanas'], true) && in_array($key, ['carne vacuno','carne cerdo','ave'], true)) {
            $part = ['carne vacuno'=>'Vacuno del mix','carne cerdo'=>'Cerdo del mix','ave'=>'Ave del mix'][$key];
            return [$add($part), $add('Mix de carnes')];
        }
        if ($key === 'carne vacuno') return [$add('Churrasco Vacuno')];
        if ($key === 'huevo' || $key === 'huevo cocido') return [$add('Huevo'),$add('Huevo Cocido')];
        if ($key === 'huevo frito' || $key === 'huevos fritos') return [$add('Huevo'),$add('Huevo Frito')];
        return [$aliases[$key] ?? $add($raw)];
    };
    foreach ($catalog['meats'] ?? [] as $m) $add($m['name']);
    foreach ($catalog['addOns'] ?? [] as $a) $resolve($a['name'], '');
    $lookup = [];
    foreach ($catalog['categories'] ?? [] as $cat) foreach ($cat['items'] ?? [] as $p) $lookup[$p['id']] = [$cat,$p];
    $recipes = []; $inferred = [];
    $build = function(array $cat, array $p) use (&$build, &$inferred, $lookup, $resolve, $add): array {
        $components = !empty($p['components']) ? $p['components'] : [$p];
        $result = [];
        foreach ($components as $component) {
            $cc = $cat; $base = $component['baseIngredients'] ?? [];
            if (!empty($component['productId']) && isset($lookup[$component['productId']])) {
                [$cc,$referenced] = $lookup[$component['productId']];
                $base = $component['baseIngredients'] ?? $referenced['baseIngredients'] ?? [];
            }
            $cid = $cc['id']; $name = $component['productName'] ?? $component['name'] ?? $p['name'];
            $implicit = [];
            if (str_starts_with($cid, 'completos-') || $cid === 'sandwich') $implicit[] = 'Pan';
            if (!$base && in_array($cid,['papas-fritas','salchipapas'],true)) {
                $implicit[]='Papas'; if ($cid==='salchipapas') $implicit[]='Vienesas';
                $inferred[]=$cat['name'].' / '.$p['name'];
            }
            if (!$base && $cid==='completos-churrasco-lomo') {
                $implicit[]='Churrasco Lomo';
                if (str_contains(av_norm($name),'italiano')) $implicit=array_merge($implicit,['Palta','Tomate']);
                if (str_contains(av_norm($name),'luco')) $implicit[]='Queso';
                $inferred[]=$cat['name'].' / '.$p['name'];
            }
            // Drinks are managed by product and size rather than guessing their composition.
            if (!$base && !$implicit) {
                $drink=$name.' ('.$cc['name'].')'; $implicit[]=$drink;
                $size=trim(preg_replace('/\bbebidas?\b/', '', av_norm($cc['name'])));
                $add($drink, [$name.' '.$size]);
            }
            $entries=[];
            foreach ($base as $raw) $entries[]=['remove'=>$raw,'ids'=>$resolve($raw,$cid),'mayo'=>av_norm($raw)==='mayonesa'];
            foreach ($implicit as $raw) {
                // Pan can be removed only where the actual recipe offers that option.
                if (!in_array($raw,$base,true)) $entries[]=['remove'=>'','ids'=>$resolve($raw,$cid),'mayo'=>false];
            }
            $result[]=['entries'=>$entries, 'meat'=>!empty($component['requiresMeatChoice']) || in_array('Carne',$base,true),
                'mayo'=>array_key_exists('requiresMayoChoice',$component) ? (bool)$component['requiresMayoChoice'] : in_array('Mayonesa',$base,true)];
        }
        return $result;
    };
    foreach ($catalog['categories'] ?? [] as $cat) foreach ($cat['items'] ?? [] as $p) $recipes[$cat['id'].'/'.$p['id']]=$build($cat,$p);
    // Alias selections are already normalized; prepared egg choices also need the general egg flag.
    $selections=[];
    foreach ($registry as $r) foreach ($r['aliases'] as $key) $selections[$key]=[$r['id']];
    foreach (['huevo','huevo cocido','huevo frito','huevos fritos'] as $key) $selections[$key]=$resolve($key,'');
    return ['ingredients'=>array_values($registry),'recipes'=>$recipes,'selections'=>$selections,'inferredRecipes'=>array_values(array_unique($inferred))];
}
function av_setup(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS ingredient_availability (ingredient_id VARCHAR(160) PRIMARY KEY, available TINYINT(1) NOT NULL DEFAULT 1, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by VARCHAR(64) NOT NULL DEFAULT 'setup') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS ingredient_availability_audit (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, ingredient_id VARCHAR(160) NOT NULL, available TINYINT(1) NOT NULL, actor VARCHAR(64) NOT NULL, changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS ingredient_stock (ingredient_id VARCHAR(160) PRIMARY KEY, controlled TINYINT(1) NOT NULL DEFAULT 0, quantity INT NOT NULL DEFAULT 0, low_threshold INT NOT NULL DEFAULT 0, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by VARCHAR(64) NOT NULL DEFAULT 'setup') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS ingredient_stock_audit (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, ingredient_id VARCHAR(160) NOT NULL, change_amount INT NOT NULL, quantity_after INT NOT NULL, reason VARCHAR(80) NOT NULL, actor VARCHAR(64) NOT NULL, changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_stock_audit_ingredient (ingredient_id), INDEX idx_stock_audit_changed (changed_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}
function av_snapshot(PDO $pdo, bool $lock=false): array {
    $model=av_model(av_catalog($pdo));
    $suffix=$lock?' FOR UPDATE':'';
    $availability=$pdo->query('SELECT ingredient_id,available,updated_at,updated_by FROM ingredient_availability'.$suffix)->fetchAll();
    $stock=$pdo->query('SELECT ingredient_id,controlled,quantity,low_threshold,updated_at,updated_by FROM ingredient_stock'.$suffix)->fetchAll();
    $model['states']=[];
    foreach ($availability as $r) $model['states'][$r['ingredient_id']]=['available'=>(bool)$r['available'],'controlled'=>!$r['available'],'quantity'=>$r['available']?null:0,'lowThreshold'=>0,'updatedAt'=>$r['updated_at'],'updatedBy'=>$r['updated_by']];
    foreach ($stock as $r) {
        $controlled=(bool)$r['controlled']; $quantity=(int)$r['quantity'];
        $model['states'][$r['ingredient_id']]=['available'=>$controlled ? $quantity>0 : true,'controlled'=>$controlled,'quantity'=>$controlled?$quantity:null,'lowThreshold'=>(int)$r['low_threshold'],'low'=>$controlled && $quantity>0 && $quantity<=(int)$r['low_threshold'],'updatedAt'=>$r['updated_at'],'updatedBy'=>$r['updated_by']];
    }
    return $model;
}
function av_requirements(array $model, array $items): array {
    $needs=[]; $products=[];
    $consume=function(array $ids, string $product, int $amount=1) use (&$needs,&$products) { foreach ($ids as $id) { if (!$id) continue; $needs[$id]=($needs[$id]??0)+max(1,$amount); $products[$id]=$products[$id]??$product; } };
    $selection=function(string $raw, string $product, int $amount=1) use ($model,$consume) { $consume($model['selections'][av_norm($raw)]??[],$product,$amount); };
    foreach ($items as $item) {
        $key=($item['categoryId']??'').'/'.($item['productId']??'');
        if (!isset($model['recipes'][$key])) throw new InvalidArgumentException('El producto ya no está en el catálogo. Actualiza la página.');
        $product=$item['productName']??$key; $defs=$model['recipes'][$key]; $units=$item['units']??[];
        if (!$units) $units=[['components'=>[]]];
        $qty=max(1,(int)($item['quantity']??count($units)));
        if (count($units)<$qty) $qty=count($units);
        foreach ($units as $unit) foreach ($defs as $index=>$def) {
            $chosen=$unit['components'][$index]??[]; $removed=$chosen['removed']??[];
            foreach ($def['entries'] as $entry) { if ($entry['remove']!=='' && in_array($entry['remove'],$removed,true)) continue; if ($entry['mayo'] && !empty($chosen['mayoChoice'])) continue; $consume($entry['ids'],$product); }
            if ($def['meat'] && !in_array('Carne',$removed,true)) $selection($chosen['meatChoice']??'',$product);
            if ($def['mayo'] && !in_array('Mayonesa',$removed,true) && ($chosen['mayoChoice']??'')!=='Sin Mayo') { $consume(['mayonesa'],$product); $selection($chosen['mayoChoice']??'',$product); }
            $selection($chosen['extraMeatChoice']??'',$product);
            foreach ($chosen['baseAddOns']??[] as $a) $selection(is_array($a)?($a['name']??''):$a,$product);
            foreach ($chosen['extraAddOns']??[] as $a) { $a=is_array($a)?$a:['name'=>$a,'quantity'=>1]; $selection($a['name']??'',$product,max(1,(int)($a['quantity']??1))); }
        }
        if ($qty>count($units)) foreach ($defs as $def) foreach ($def['entries'] as $entry) $consume($entry['ids'],$product,$qty-count($units));
    }
    return ['needs'=>$needs,'products'=>$products];
}
function av_violations(array $model, array $items): array {
    $calc=av_requirements($model,$items); $names=array_column($model['ingredients'],'name','id'); $bad=[];
    foreach ($calc['needs'] as $id=>$needed) {
        $state=$model['states'][$id]??['controlled'=>false,'available'=>true,'quantity'=>null,'lowThreshold'=>0];
        if (($state['controlled']??false) && (($state['quantity']??0)<$needed || ($state['available']??true)===false)) $bad[]=['product'=>$calc['products'][$id]??$id,'ingredient'=>$names[$id]??$id,'id'=>$id,'required'=>$needed,'available'=>(int)($state['quantity']??0)];
    }
    return $bad;
}
function av_reserve(PDO $pdo, array $items, string $actor='pedido'): void {
    $model=av_snapshot($pdo,true); $calc=av_requirements($model,$items); $bad=av_violations($model,$items);
    if ($bad) throw new DomainException('Stock insuficiente: '.implode('; ',array_map(fn($b)=>$b['product'].' → '.$b['ingredient'].' (necesita '.$b['required'].', quedan '.$b['available'].')',$bad)).'.');
    $update=$pdo->prepare('UPDATE ingredient_stock SET quantity=quantity-?,updated_at=NOW(),updated_by=? WHERE ingredient_id=? AND controlled=1');
    $audit=$pdo->prepare('INSERT INTO ingredient_stock_audit (ingredient_id,change_amount,quantity_after,reason,actor) SELECT ingredient_id,?,?,?,? FROM ingredient_stock WHERE ingredient_id=?');
    foreach ($calc['needs'] as $id=>$needed) if (($model['states'][$id]['controlled']??false)) { $update->execute([$needed,$actor,$id]); $audit->execute([-$needed,$model['states'][$id]['quantity']-$needed,'sale',$actor,$id]); }
}
function av_release(PDO $pdo, array $items, string $actor='devolucion'): void {
    $model=av_snapshot($pdo,true); $calc=av_requirements($model,$items); $update=$pdo->prepare('UPDATE ingredient_stock SET quantity=quantity+?,updated_at=NOW(),updated_by=? WHERE ingredient_id=? AND controlled=1'); $audit=$pdo->prepare('INSERT INTO ingredient_stock_audit (ingredient_id,change_amount,quantity_after,reason,actor) SELECT ingredient_id,?,?,?,? FROM ingredient_stock WHERE ingredient_id=?');
    foreach ($calc['needs'] as $id=>$needed) if (($model['states'][$id]['controlled']??false)) { $update->execute([$needed,$actor,$id]); $audit->execute([$needed,$model['states'][$id]['quantity']+$needed,'release',$actor,$id]); }
}
function av_replace(PDO $pdo, array $oldItems, array $newItems, bool $oldReserved=true, string $actor='edicion'): void { if ($oldReserved) av_release($pdo,$oldItems,$actor); av_reserve($pdo,$newItems,$actor); }
function av_guard(PDO $pdo, array $items): void { av_reserve($pdo,$items); }
function av_stock_set(PDO $pdo, string $id, bool $controlled, int $quantity, int $threshold, string $actor): void {
    $valid=array_column(av_model(av_catalog($pdo))['ingredients'],'id'); if (!in_array($id,$valid,true)) throw new InvalidArgumentException('Ingrediente desconocido');
    $q=$pdo->prepare('INSERT INTO ingredient_stock (ingredient_id,controlled,quantity,low_threshold,updated_by) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE controlled=VALUES(controlled),quantity=VALUES(quantity),low_threshold=VALUES(low_threshold),updated_at=NOW(),updated_by=VALUES(updated_by)'); $q->execute([$id,(int)$controlled,max(0,$quantity),max(0,$threshold),$actor]);
}
function av_set(PDO $pdo, array $ids, bool $available, string $actor): void {
    $valid=array_column(av_model(av_catalog($pdo))['ingredients'],'id');
    foreach ($ids as $id) if (!in_array($id,$valid,true)) throw new InvalidArgumentException('Ingrediente desconocido');
    $pdo->beginTransaction();
    try {
        $q=$pdo->prepare('INSERT INTO ingredient_availability (ingredient_id,available,updated_by) VALUES (?,?,?) ON DUPLICATE KEY UPDATE available=VALUES(available),updated_at=NOW(),updated_by=VALUES(updated_by)');
        $audit=$pdo->prepare('INSERT INTO ingredient_availability_audit (ingredient_id,available,actor) VALUES (?,?,?)');
        foreach (array_unique($ids) as $id) {$q->execute([$id,(int)$available,$actor]);$audit->execute([$id,(int)$available,$actor]);}
        $pdo->commit();
    } catch (Throwable $e) {$pdo->rollBack();throw $e;}
}
