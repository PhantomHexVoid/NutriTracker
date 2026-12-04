const $=id=>document.getElementById(id);
const defaults={calories:2000,protein:130,carbs:220,fat:70};
function readStored(key,fallback){try{const value=JSON.parse(localStorage.getItem(key)||'null');return value&&typeof value==='object'?value:fallback}catch(e){return fallback}}
let goals={...defaults,...readStored('nt-goals',{})};
let data=readStored('nt-days',{});
let favorites=readStored('nt-favorites',[]);
let mealFavorites=readStored('nt-meal-favorites',[]);
let selectedDate=isoDate(new Date()), pendingFood=null, editingFoodId=null, foodValuesPer100=false;
let nutritionPer100={kcal:0,protein:0,carbs:0,fat:0}, syncingNutrition=false;
const meals=['Petit-déjeuner','Déjeuner','Dîner','Collation'];
function isoDate(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function day(){if(!data[selectedDate])data[selectedDate]=[];return data[selectedDate]}
function save(){localStorage.setItem('nt-days',JSON.stringify(data))}
function fmt(n){return Math.round(n*10)/10}
function prettyDate(s){return new Date(s+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
function totals(items){return items.reduce((a,x)=>{for(const k of ['calories','protein','carbs','fat'])a[k]+=Number(x[k]||0);return a},{calories:0,protein:0,carbs:0,fat:0})}
function setProgressBar(id, consumed, goal){
  const percent=goal>0?(consumed/goal)*100:0;
  const bar=$(id);
  bar.style.width=Math.min(100,Math.max(0,percent))+'%';
  bar.classList.remove('zone-neon','zone-over');
  if(percent>100)bar.classList.add('zone-over');
  else if(percent>=90)bar.classList.add('zone-neon');
  return percent;
}
function render(){
  const items=day(), t=totals(items), pct=setProgressBar('calorieBar',t.calories,goals.calories);
  $('dateLabel').textContent=prettyDate(selectedDate);
  $('caloriesNow').textContent=Math.round(t.calories).toLocaleString('fr-FR');$('calorieGoal').textContent=goals.calories.toLocaleString('fr-FR');
  $('caloriePercent').textContent=Math.round(pct)+' %';
  $('calorieRemaining').textContent=t.calories<=goals.calories?`${Math.round(goals.calories-t.calories)} kcal restantes`:`${Math.round(t.calories-goals.calories)} kcal au-dessus de l'objectif`;
  for(const k of ['protein','carbs','fat']){$(k+'Now').textContent=fmt(t[k])+' g';setProgressBar(k+'Bar',t[k],goals[k]);$(k+'Meta').textContent=`Objectif : ${goals[k]} g`}
  $('mealList').innerHTML=meals.map(m=>{const group=items.filter(x=>x.meal===m),sum=totals(group);return `<section class="meal-group"><div class="meal-title"><span>${m}</span><div class="meal-title-tools">${group.length?`<button type="button" class="save-meal-favorite" data-meal="${esc(m)}" aria-label="Enregistrer ${esc(m)} en favori" title="Enregistrer ce repas en favori">☆</button>`:''}<small>${Math.round(sum.calories)} kcal</small></div></div>${group.length?group.map(x=>`<div class="food-row editable-food" data-edit-id="${x.id}" role="button" tabindex="0" aria-label="Modifier ${esc(x.name)}"><div><strong>${esc(x.name)}</strong><small>${x.qty} g · P ${fmt(x.protein)} g · G ${fmt(x.carbs)} g · L ${fmt(x.fat)} g</small></div><div class="food-kcal">${Math.round(x.calories)} kcal <button class="copy-food" data-id="${x.id}" aria-label="Copier vers un autre repas" title="Copier vers un autre repas">⧉</button><button class="remove-food" data-id="${x.id}" aria-label="Supprimer">×</button></div></div>`).join(''):'<div class="empty">Aucun aliment ajouté</div>'}</section>`}).join('');
  document.querySelectorAll('.save-meal-favorite').forEach(b=>b.onclick=e=>{
    e.stopPropagation();
    const meal=b.dataset.meal, group=day().filter(x=>x.meal===meal);
    if(!group.length)return;
    pendingMealFavorite={meal,items:group.map(({id,...item})=>({...item}))};
    $('mealFavoriteName').value=meal+' habituel';
    $('mealFavoriteType').value=meal;
    $('saveMealFavoriteCount').textContent=`${group.length} aliment${group.length>1?'s':''} · ${Math.round(totals(group).calories)} kcal`;
    $('saveMealFavoriteDialog').showModal();
  });
  document.querySelectorAll('.remove-food').forEach(b=>b.onclick=e=>{e.stopPropagation();data[selectedDate]=day().filter(x=>x.id!==b.dataset.id);save();render()});
  document.querySelectorAll('.copy-food').forEach(b=>b.onclick=e=>{
    e.stopPropagation();
    const source=day().find(x=>String(x.id)===String(b.dataset.id));
    if(!source)return;
    openCopyDialog(source.id);
  });
  document.querySelectorAll('.editable-food').forEach(row=>{
    const edit=()=>editFood(row.dataset.editId);
    row.onclick=e=>{if(!e.target.closest('.remove-food'))edit()};
    row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();edit()}};
  });
  renderHistory();
}
let copySourceId=null, copyTargetMeal=null;
function openCopyDialog(id){
  const source=day().find(x=>String(x.id)===String(id));
  if(!source)return;
  copySourceId=String(id);copyTargetMeal=null;
  $('copyFoodName').textContent=source.name;
  $('copyFoodDetails').textContent=`${source.qty} g · ${Math.round(source.calories)} kcal`;
  $('copyTargetStep').hidden=false;$('copyConfirmStep').hidden=true;
  $('copyTargetChoices').innerHTML=meals.filter(m=>m!==source.meal).map(m=>`<button type="button" class="copy-target" data-meal="${esc(m)}">${esc(m)}</button>`).join('');
  $('copyDialog').showModal();
  document.querySelectorAll('.copy-target').forEach(b=>b.onclick=()=>{
    copyTargetMeal=b.dataset.meal;
    $('copyTargetStep').hidden=true;$('copyConfirmStep').hidden=false;
    $('copyConfirmText').textContent=`Copier cet aliment vers ${copyTargetMeal} ?`;
  });
}
$('copyBack').onclick=()=>{
  $('copyTargetStep').hidden=false;$('copyConfirmStep').hidden=true;copyTargetMeal=null;
};
$('copyCancel').onclick=$('copyCancelBottom').onclick=()=>{$('copyDialog').close();copySourceId=null;copyTargetMeal=null};
$('copyConfirm').onclick=()=>{
  const source=day().find(x=>String(x.id)===String(copySourceId));
  if(!source||!copyTargetMeal)return;
  const copy={...source,meal:copyTargetMeal,id:(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2)}`)};
  data[selectedDate]=[...day(),copy];save();
  $('copyDialog').close();copySourceId=null;copyTargetMeal=null;render();
};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderHistory(){
  const dates=Object.keys(data).filter(d=>data[d]?.length).sort().reverse().slice(0,7);
  const today=new Date();today.setHours(12,0,0,0);
  let sevenDayCalories=0;
  for(let i=0;i<7;i++){
    const d=new Date(today);d.setDate(today.getDate()-i);
    sevenDayCalories+=totals(data[isoDate(d)]||[]).calories;
  }
  const average=Math.round(sevenDayCalories/7);
  const recentHtml=dates.length?dates.map(d=>{let c=totals(data[d]).calories;return `<div class="history-row"><span>${new Date(d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'})}</span><div class="history-track"><i style="width:${Math.min(100,c/goals.calories*100)}%"></i></div><b>${Math.round(c)} kcal</b></div>`}).join(''):'<div class="empty">Ton historique apparaîtra ici dès tes premiers repas.</div>';
  $('historyPanel').innerHTML=recentHtml;
  const weekStart=(date)=>{const d=new Date(date);d.setHours(12,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d;};
  const currentWeekStart=weekStart(today);
  const weekCards=[];
  // Les moyennes hebdomadaires ne comptent que les jours avec un total calorique enregistré.
  const dayCalories=(date)=>totals(data[isoDate(date)]||[]).calories;
  let currentTotal=0,currentActiveDays=0,previousComparableTotal=0,previousComparableActiveDays=0;
  const elapsedDays=Math.floor((today-currentWeekStart)/86400000)+1;
  for(let i=0;i<elapsedDays;i++){
    const d=new Date(currentWeekStart);d.setDate(currentWeekStart.getDate()+i);
    const c=dayCalories(d);if(c>0){currentTotal+=c;currentActiveDays++;}
    const prev=new Date(d);prev.setDate(d.getDate()-7);
    const pc=dayCalories(prev);if(pc>0){previousComparableTotal+=pc;previousComparableActiveDays++;}
  }
  const comparableCurrentAvg=currentActiveDays?currentTotal/currentActiveDays:0;
  const comparablePreviousAvg=previousComparableActiveDays?previousComparableTotal/previousComparableActiveDays:0;
  let currentChange='';
  if(comparablePreviousAvg>0&&currentActiveDays>0){
    const pct=((comparableCurrentAvg-comparablePreviousAvg)/comparablePreviousAvg)*100;
    currentChange=`<span class="week-change ${pct<=0?'down':'up'}">${pct>0?'+':''}${pct.toFixed(1).replace('.',',')} %</span>`;
  }
  for(let w=0;w<5;w++){
    const start=new Date(currentWeekStart);start.setDate(start.getDate()-7*w);
    const end=new Date(start);end.setDate(end.getDate()+6);
    const isCurrent=w===0;
    const days=isCurrent?elapsedDays:7;
    let total=0,activeDays=0;
    for(let i=0;i<days;i++){
      const d=new Date(start);d.setDate(start.getDate()+i);
      const c=dayCalories(d);if(c>0){total+=c;activeDays++;}
    }
    const avg=activeDays?Math.round(total/activeDays):null;
    const label=isCurrent?'Semaine actuelle':w===1?'Semaine précédente':`Il y a ${w} semaines`;
    const dateLabel=`${start.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})} – ${end.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})}`;
    const change=isCurrent?currentChange:'';
    const avgLabel=avg===null?'—':avg.toLocaleString('fr-FR');
    const dayLabel=`${activeDays} jour${activeDays>1?'s':''} renseigné${activeDays>1?'s':''}`;
    weekCards.push(`<div class="week-stat ${isCurrent?'current':''}"><div class="week-label"><strong>${label}</strong><small>${dateLabel} · ${dayLabel}</small></div><strong class="week-average">${avgLabel} <small>kcal / jour</small></strong>${change}</div>`);
  }
  $('historyStats').innerHTML=`<section class="history-stats-card"><div class="eyebrow">MOYENNE MOBILE</div><div class="seven-day-stat"><span>Moyenne des 7 derniers jours</span><strong>${average.toLocaleString('fr-FR')} kcal <small>/ jour</small></strong></div></section><section class="history-stats-card"><div class="eyebrow">BILAN HEBDOMADAIRE</div><h3>Moyenne calorique quotidienne</h3><p class="hint">Semaines du lundi au dimanche</p>${weekCards.join('')}</section>`;
  $('fullHistory').innerHTML=dates.length?dates.map(d=>{let t=totals(data[d]);return `<div class="history-entry">${prettyDate(d)}<b>${Math.round(t.calories)} kcal</b><div class="hint">Protéines ${fmt(t.protein)} g · Glucides ${fmt(t.carbs)} g · Lipides ${fmt(t.fat)} g</div></div>`}).join(''):'<p class="hint">Aucune journée enregistrée pour le moment.</p>';
}
function openFood(){pendingFood=null;editingFoodId=null;updateFavoriteButton(null);foodValuesPer100=false;setFoodFormMode();activeFoodSource='generic';document.querySelectorAll('.source-tab').forEach(b=>b.classList.toggle('active',b.dataset.source==='generic'));$('foodName').value='';$('foodQty').value=100;setNutritionBase({kcal:0,protein:0,carbs:0,fat:0},100);$('foodSearch').value='';$('searchResults').innerHTML='';$('searchStatus').textContent='Recherche dans la base Ciqual 2025 (aliments génériques).';document.querySelector('[data-tab="search"]').click();$('foodDialog').showModal()}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));$('searchPane').hidden=b.dataset.tab!=='search';$('manualPane').hidden=b.dataset.tab!=='manual'});
$('addBtn').onclick=openFood;
let activeFoodSource='generic';
let ciqualFoods=[];
let ciqualReady=false;
fetch('./ciqual-2025.json').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(rows=>{
  ciqualFoods=rows;ciqualReady=true;
  if($('searchStatus')) $('searchStatus').textContent='Base Ciqual 2025 chargée · 3 484 aliments disponibles hors connexion après le premier chargement.';
}).catch(()=>{
  if($('searchStatus')) $('searchStatus').textContent='Base Ciqual indisponible. Recharge l’application avec une connexion Internet.';
});
// Normalize accents, punctuation and plurals for forgiving local search.
function normFood(s){return String(s||'').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()}
function setFoodFormMode(){
  const suffix=' (portion)';
  $('foodKcal').parentElement.firstChild.textContent='Calories'+suffix;
  $('foodProtein').parentElement.firstChild.textContent='Prot.'+suffix;
  $('foodCarbs').parentElement.firstChild.textContent='Gluc.'+suffix;
  $('foodFat').parentElement.firstChild.textContent='Lip.'+suffix;
  const hint=$('foodManualHint');
  if(hint)hint.textContent='Les valeurs affichées correspondent à la quantité indiquée. Tu peux les corriger : si tu changes les grammes, tous les totaux se recalculent automatiquement.';
  $('saveFood').textContent=editingFoodId?'Enregistrer les modifications':'Ajouter au journal';
}
function setNutritionBase(values, qty=Number($('foodQty').value)||100){
  nutritionPer100={kcal:Number(values.kcal)||0,protein:Number(values.protein)||0,carbs:Number(values.carbs)||0,fat:Number(values.fat)||0};
  syncingNutrition=true; const factor=(Number(qty)||0)/100;
  $('foodKcal').value=Number((nutritionPer100.kcal*factor).toFixed(2));
  $('foodProtein').value=Number((nutritionPer100.protein*factor).toFixed(2));
  $('foodCarbs').value=Number((nutritionPer100.carbs*factor).toFixed(2));
  $('foodFat').value=Number((nutritionPer100.fat*factor).toFixed(2)); syncingNutrition=false;
}
function refreshNutritionForQuantity(){
  if(syncingNutrition)return;
  const factor=(Number($('foodQty').value)||0)/100; syncingNutrition=true;
  $('foodKcal').value=Number((nutritionPer100.kcal*factor).toFixed(2));
  $('foodProtein').value=Number((nutritionPer100.protein*factor).toFixed(2));
  $('foodCarbs').value=Number((nutritionPer100.carbs*factor).toFixed(2));
  $('foodFat').value=Number((nutritionPer100.fat*factor).toFixed(2)); syncingNutrition=false;
}
function updateNutritionBaseFromField(field,key){
  if(syncingNutrition)return;
  const factor=(Number($('foodQty').value)||0)/100;
  if(factor>0)nutritionPer100[key]=(Number($(field).value)||0)/factor;
}
$('foodQty').addEventListener('input',refreshNutritionForQuantity);
[['foodKcal','kcal'],['foodProtein','protein'],['foodCarbs','carbs'],['foodFat','fat']].forEach(([id,key])=>$(id).addEventListener('input',()=>updateNutritionBaseFromField(id,key)));

function favoriteKey(item){return String(item.name||'').trim().toLocaleLowerCase('fr')+'|'+Number(item.qty||0)+'|'+Number(item.calories||0)+'|'+Number(item.protein||0)+'|'+Number(item.carbs||0)+'|'+Number(item.fat||0)}
function isFavorite(item){const key=favoriteKey(item);return favorites.some(x=>favoriteKey(x)===key)}
function updateFavoriteButton(item){
  const btn=$('toggleFoodFavorite');
  if(!btn)return;
  btn.hidden=!editingFoodId;
  const active=!!(item&&isFavorite(item));
  btn.textContent=active?'★':'☆';
  btn.classList.toggle('is-favorite',active);
  btn.setAttribute('aria-label',active?'Retirer des favoris':'Ajouter aux favoris');
  btn.title=active?'Retirer des favoris':'Ajouter aux favoris';
}
function currentEditedFood(){
  const qty=Number($('foodQty').value)||0;
  return {name:$('foodName').value.trim(),qty,calories:Number($('foodKcal').value)||0,protein:Number($('foodProtein').value)||0,carbs:Number($('foodCarbs').value)||0,fat:Number($('foodFat').value)||0};
}
function renderFavorites(){
  const list=$('favoritesList');if(!list)return;
  $('favoritesEmpty').hidden=(favorites.length+mealFavorites.length)>0;
  const foodHtml=favorites.map((item,index)=>`<div class="favorite-item"><div class="favorite-item-info"><strong>☆ ${esc(item.name)}</strong><small>${item.qty} g · ${Math.round(item.calories)} kcal · P ${fmt(item.protein)} g · G ${fmt(item.carbs)} g · L ${fmt(item.fat)} g</small></div><div class="favorite-item-actions"><select class="favorite-meal" data-index="${index}" aria-label="Choisir le repas"><option>Petit-déjeuner</option><option>Déjeuner</option><option>Dîner</option><option>Collation</option></select><button type="button" class="favorite-add" data-index="${index}" aria-label="Ajouter ${esc(item.name)}">＋</button><button type="button" class="favorite-delete" data-kind="food" data-index="${index}" aria-label="Supprimer ${esc(item.name)} des favoris">×</button></div></div>`).join('');
  const presetHtml=mealFavorites.map((preset,index)=>`<div class="favorite-item preset-favorite"><div class="favorite-item-info"><strong>🍽️ ${esc(preset.name)}</strong><small>${esc(preset.type==='plat'?'Plat':preset.type)} · ${preset.items.length} aliment${preset.items.length>1?'s':''} · ${Math.round(totals(preset.items).calories)} kcal</small><small>${preset.items.map(x=>esc(x.name)+' ('+x.qty+' g)').join(' · ')}</small></div><div class="favorite-item-actions"><select class="preset-target-meal" data-index="${index}" aria-label="Choisir le repas"><option ${preset.type==='Petit-déjeuner'?'selected':''}>Petit-déjeuner</option><option ${preset.type==='Déjeuner'?'selected':''}>Déjeuner</option><option ${preset.type==='Dîner'?'selected':''}>Dîner</option><option ${preset.type==='Collation'?'selected':''}>Collation</option></select><button type="button" class="favorite-add-preset" data-index="${index}" aria-label="Ajouter ${esc(preset.name)}">＋</button><button type="button" class="favorite-delete" data-kind="meal" data-index="${index}" aria-label="Supprimer ${esc(preset.name)} des favoris">×</button></div></div>`).join('');
  list.innerHTML=foodHtml+presetHtml;
  document.querySelectorAll('.favorite-delete').forEach(btn=>btn.onclick=()=>{
    const index=Number(btn.dataset.index);
    if(btn.dataset.kind==='food'){
      favorites.splice(index,1);
      localStorage.setItem('nt-favorites',JSON.stringify(favorites));
    }else{
      mealFavorites.splice(index,1);
      localStorage.setItem('nt-meal-favorites',JSON.stringify(mealFavorites));
    }
    renderFavorites();
  });
  document.querySelectorAll('.favorite-add').forEach(btn=>btn.onclick=()=>{
    const item=favorites[Number(btn.dataset.index)];if(!item)return;
    const select=document.querySelector(`.favorite-meal[data-index="${btn.dataset.index}"]`);
    const meal=select?select.value:'Petit-déjeuner';
    data[selectedDate]=[...(data[selectedDate]||[]),{...item,meal,id:(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2)}`)}];
    save();render();$('favoritesDialog').close();
  });
  document.querySelectorAll('.favorite-add-preset').forEach(btn=>btn.onclick=()=>{
    const preset=mealFavorites[Number(btn.dataset.index)];if(!preset)return;
    const select=document.querySelector(`.preset-target-meal[data-index="${btn.dataset.index}"]`);
    const targetMeal=select?select.value:(preset.type==='plat'?'Déjeuner':preset.type);
    const copies=preset.items.map((item,index)=>({...item,meal:targetMeal,id:(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`)}));
    data[selectedDate]=[...(data[selectedDate]||[]),...copies];save();render();$('favoritesDialog').close();
  });
}
let pendingMealFavorite=null;
function closeSaveMealFavorite(){ $('saveMealFavoriteDialog').close(); pendingMealFavorite=null; }
$('closeSaveMealFavorite').onclick=closeSaveMealFavorite;
$('cancelSaveMealFavorite').onclick=closeSaveMealFavorite;
$('confirmSaveMealFavorite').onclick=()=>{
  if(!pendingMealFavorite)return;
  const name=$('mealFavoriteName').value.trim();if(!name){$('mealFavoriteName').focus();return}
  const type=$('mealFavoriteType').value;
  mealFavorites.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),name,type,items:pendingMealFavorite.items.map(x=>({...x}))});
  localStorage.setItem('nt-meal-favorites',JSON.stringify(mealFavorites));
  closeSaveMealFavorite();
  if($('favoritesDialog').open)renderFavorites();
};
$('openFavorites').onclick=()=>{renderFavorites();$('favoritesDialog').showModal()};
$('closeFavorites').onclick=()=>$('favoritesDialog').close();
$('toggleFoodFavorite').onclick=()=>{
  if(!editingFoodId)return;
  const item=currentEditedFood();
  if(!item.name||item.qty<=0)return;
  const key=favoriteKey(item);
  if(favorites.some(x=>favoriteKey(x)===key))favorites=favorites.filter(x=>favoriteKey(x)!==key);
  else favorites.push(item);
  localStorage.setItem('nt-favorites',JSON.stringify(favorites));
  updateFavoriteButton(item);
};
function editFood(id){
  const item=day().find(x=>x.id===id);if(!item)return;
  editingFoodId=id;foodValuesPer100=false;pendingFood=null;setFoodFormMode();
  $('foodName').value=item.name;$('foodQty').value=item.qty;
  const divisor=item.qty/100||1;
  setNutritionBase({kcal:item.calories/divisor,protein:item.protein/divisor,carbs:item.carbs/divisor,fat:item.fat/divisor},item.qty);
  $('mealType').value=item.meal;
  updateFavoriteButton(item);
  $('searchResults').innerHTML='';$('searchStatus').textContent='Modifie les informations puis enregistre.';
  document.querySelector('[data-tab="manual"]').click();$('foodDialog').showModal();
}
function chooseFood(item){
  pendingFood={name:item.name,qty:100,kcal:Number(item.kcal)||0,protein:Number(item.protein)||0,carbs:Number(item.carbs)||0,fat:Number(item.fat)||0};
  foodValuesPer100=false;setFoodFormMode();document.querySelector('[data-tab="manual"]').click();
  $('foodName').value=item.name;$('foodQty').value=100;
  setNutritionBase({kcal:pendingFood.kcal,protein:pendingFood.protein,carbs:pendingFood.carbs,fat:pendingFood.fat},100);
  $('searchStatus').textContent='Aliment sélectionné. Vérifie la quantité et les valeurs avant ajout.';
}
document.querySelectorAll('.source-tab').forEach(btn=>btn.onclick=()=>{
  activeFoodSource=btn.dataset.source;
  document.querySelectorAll('.source-tab').forEach(b=>b.classList.toggle('active',b===btn));
  $('searchStatus').textContent=activeFoodSource==='generic'?'Recherche dans les 3 484 aliments Ciqual 2025. Valeurs pour 100 g.':'Recherche de produits emballés dans Open Food Facts.';
  $('searchResults').innerHTML='';
});
$('searchFoods').onclick=async()=>{
 const q=$('foodSearch').value.trim(); if(!q){$('searchStatus').textContent='Saisis un aliment à rechercher.';return}
 $('searchStatus').textContent='Recherche en cours…';$('searchResults').innerHTML='';
 if(activeFoodSource==='generic'){
   const nq=normFood(q);
   const terms=nq.split(' ').filter(Boolean);
   if(!ciqualReady){$('searchStatus').textContent='Chargement de la base alimentaire… Réessaie dans un instant.';return}
   const results=ciqualFoods.map(f=>{
     const n=normFood(f.name), tokens=n.split(' ');
     let score=0, direct=0;
     for(const t of terms){
       // Treat singular/plural as equivalent (lentille/lentilles, haricot/haricots).
       const stem=t.endsWith('s')?t.slice(0,-1):t;
       const matching=tokens.filter(w=>w===t||w===stem||w.startsWith(stem)||stem.startsWith(w));
       if(matching.length){
         score+=matching.length*8;
         if(tokens[0]===t||tokens[0]===stem||tokens[0].startsWith(stem)) {score+=30;direct++;}
       } else if(n.includes(t)) score+=1;
     }
     if(terms.length>1 && terms.every(t=>{
       const stem=t.endsWith('s')?t.slice(0,-1):t;
       return tokens.some(w=>w===t||w===stem||w.startsWith(stem)||stem.startsWith(w));
     })) score+=12;
     // Prefer raw/basic ingredients over prepared dishes when the query names the ingredient.
     if(direct>0 && /fruits, legumes|legumineuses/.test(normFood(f.group))) score+=12;
     if(direct>0 && /preemballe|soupe|salade|galette|saucisse|plat/.test(n)) score-=18;
     return {f,score,direct};
   }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.f.name.localeCompare(b.f.name,'fr')).slice(0,30).map(x=>x.f);
   $('searchStatus').textContent=results.length?`${results.length} aliments trouvés · valeurs pour 100 g`:'Aucun résultat. Essaie un terme plus court ou passe en Produits de marque.';
   $('searchResults').innerHTML=results.map((f,i)=>`<button type="button" class="result-item" data-generic="${i}"><strong>${esc(f.name)}</strong><small>Pour 100 g : ${Math.round(f.kcal)} kcal · P ${fmt(f.protein)} g · G ${fmt(f.carbs)} g · L ${fmt(f.fat)} g</small></button>`).join('');
   document.querySelectorAll('[data-generic]').forEach(b=>b.onclick=()=>chooseFood(results[Number(b.dataset.generic)]));
   return;
 }
 try{
   const url='https://world.openfoodfacts.org/cgi/search.pl?search_terms='+encodeURIComponent(q)+'&search_simple=1&action=process&json=1&page_size=20&fields=product_name,brands,nutriments,quantity,countries_tags';
   const r=await fetch(url);if(!r.ok)throw new Error('HTTP '+r.status);
   const j=await r.json();
   const products=(j.products||[]).filter(p=>p.product_name&&p.nutriments&&p.nutriments['energy-kcal_100g']!==undefined)
    .sort((a,b)=>((b.countries_tags||[]).includes('en:france')?1:0)-((a.countries_tags||[]).includes('en:france')?1:0));
   $('searchStatus').textContent=products.length?`${products.length} produits trouvés · vérifie l'étiquette`:'Aucun produit trouvé. Essaie une autre recherche.';
   $('searchResults').innerHTML=products.map((p,i)=>`<button type="button" class="result-item" data-brand="${i}"><strong>${esc(p.product_name)} ${p.brands?'· '+esc(p.brands):''}</strong><small>Pour 100 g : ${Math.round(p.nutriments['energy-kcal_100g']||0)} kcal · P ${fmt(p.nutriments.proteins_100g||0)} g · G ${fmt(p.nutriments.carbohydrates_100g||0)} g · L ${fmt(p.nutriments.fat_100g||0)} g</small></button>`).join('');
   document.querySelectorAll('[data-brand]').forEach(b=>b.onclick=()=>{const p=products[Number(b.dataset.brand)],n=p.nutriments;chooseFood({name:p.product_name,kcal:n['energy-kcal_100g']||0,protein:n.proteins_100g||0,carbs:n.carbohydrates_100g||0,fat:n.fat_100g||0})});
 }catch(e){$('searchStatus').textContent='Recherche impossible. Vérifie ta connexion ou utilise les aliments courants.'}
};
const closeFoodDialog=$('closeFoodDialog');
if(closeFoodDialog) closeFoodDialog.onclick=()=>{$('foodDialog').close()};
$('saveFood').onclick=()=>{
  let name=$('foodName').value.trim(),qty=Number($('foodQty').value),kcal=Number($('foodKcal').value),p=Number($('foodProtein').value),c=Number($('foodCarbs').value),f=Number($('foodFat').value);
  if(!name||qty<=0||!Number.isFinite(kcal)||!Number.isFinite(p)||!Number.isFinite(c)||!Number.isFinite(f)){alert('Complète le nom, la quantité et les valeurs nutritionnelles.');return}
  const values={name,qty,meal:$('mealType').value,calories:kcal,protein:p,carbs:c,fat:f};
  if(editingFoodId){
    const item=day().find(x=>x.id===editingFoodId);
    if(item){
      const wasFavorite=isFavorite(item);
      const oldKey=favoriteKey(item);
      Object.assign(item,values);
      if(wasFavorite){
        favorites=favorites.filter(x=>favoriteKey(x)!==oldKey);
        favorites.push({name:item.name,qty:item.qty,calories:item.calories,protein:item.protein,carbs:item.carbs,fat:item.fat});
        localStorage.setItem('nt-favorites',JSON.stringify(favorites));
      }
    }
  } else day().push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),...values});
  save();$('foodDialog').close();render()
};
$('settingsBtn').onclick=$('navSettings').onclick=()=>{for(const k of Object.keys(goals))$('goal'+k[0].toUpperCase()+k.slice(1)).value=goals[k];$('settingsDialog').showModal()};
$('saveGoals').onclick=()=>{for(const k of Object.keys(goals)){const v=Number($('goal'+k[0].toUpperCase()+k.slice(1)).value);if(v>0)goals[k]=v}localStorage.setItem('nt-goals',JSON.stringify(goals));render()};
$('prevDay').onclick=()=>{let d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()-1);selectedDate=isoDate(d);render()};
$('nextDay').onclick=()=>{let d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()+1);selectedDate=isoDate(d);render()};
$('todayBtn').onclick=()=>{selectedDate=isoDate(new Date());render()};
let importSourceDate=null, importSelectedMeals=new Set(), importPendingItems=[];
const importMealNames=[...meals];
function openImportDialog(){
  const previous=new Date(selectedDate+'T12:00:00');
  previous.setDate(previous.getDate()-1);
  importSourceDate=isoDate(previous);
  const source=data[importSourceDate]||[];
  const current=data[selectedDate]||[];
  $('importDateSummary').textContent=`${prettyDate(importSourceDate)} → ${prettyDate(selectedDate)}`;
  $('importCurrentSummary').textContent=`${source.length} aliment${source.length>1?'s':''} disponible${source.length>1?'s':''} · ${current.length} déjà présent${current.length>1?'s':''} sur cette journée`;
  importSelectedMeals=new Set();
  $('importChoiceStep').hidden=false;$('importConfirmStep').hidden=true;
  $('importDialogTitle').textContent='Choisir les repas';
  const counts=Object.fromEntries(importMealNames.map(m=>[m,source.filter(x=>x.meal===m).length]));
  $('importMealChoices').innerHTML=importMealNames.map(m=>`<button type="button" class="import-meal-choice" data-meal="${esc(m)}" ${counts[m]?'':'disabled'}><span>${esc(m)}</span><b>${counts[m]} aliment${counts[m]>1?'s':''}</b></button>`).join('')+
    `<button type="button" class="import-meal-choice import-all-choice" data-meal="__all" ${source.length?'':'disabled'}><span>Tous les repas</span><b>${source.length} aliment${source.length>1?'s':''}</b></button>`;
  $('importContinue').disabled=true;
  document.querySelectorAll('.import-meal-choice').forEach(btn=>btn.onclick=()=>{
    const meal=btn.dataset.meal;
    if(meal==='__all'){
      importSelectedMeals= new Set(['__all']);
    }else{
      importSelectedMeals.delete('__all');
      if(importSelectedMeals.has(meal))importSelectedMeals.delete(meal);else importSelectedMeals.add(meal);
    }
    document.querySelectorAll('.import-meal-choice').forEach(b=>b.classList.toggle('selected',b.dataset.meal==='__all'?importSelectedMeals.has('__all'):importSelectedMeals.has(b.dataset.meal)));
    const selected=source.filter(x=>importSelectedMeals.has('__all')||importSelectedMeals.has(x.meal)).length;
    $('importContinue').disabled=selected===0;
    $('importContinue').textContent=selected?`Continuer · ${selected} aliment${selected>1?'s':''}`:'Choisir les repas';
  });
  $('importDialog').showModal();
}
$('importYesterdayBtn').onclick=openImportDialog;
$('importClose').onclick=()=>$('importDialog').close();
$('importContinue').onclick=()=>{
  const source=data[importSourceDate]||[];
  importPendingItems=source.filter(x=>importSelectedMeals.has('__all')||importSelectedMeals.has(x.meal));
  if(!importPendingItems.length)return;
  const chosen=importSelectedMeals.has('__all')?'tous les repas':[...importSelectedMeals].join(', ');
  $('importDialogTitle').textContent='Confirmer l’import';
  $('importConfirmSummary').textContent=`Importer ${importPendingItems.length} aliment${importPendingItems.length>1?'s':''} (${chosen}) du ${prettyDate(importSourceDate)} vers le ${prettyDate(selectedDate)} ?`;
  $('importChoiceStep').hidden=true;$('importConfirmStep').hidden=false;
};
$('importBack').onclick=()=>{
  $('importChoiceStep').hidden=false;$('importConfirmStep').hidden=true;
  $('importDialogTitle').textContent='Choisir les repas';
};
$('importConfirm').onclick=()=>{
  const current=data[selectedDate]||[];
  const copies=importPendingItems.map((item,index)=>({...item,id:(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`)}));
  data[selectedDate]=[...current,...copies];
  save();$('importDialog').close();render();
  importPendingItems=[];importSelectedMeals=new Set();
};

function removeHistoryNav(){const nav=$('historyDialog').querySelector('.history-bottom-nav');if(nav)nav.remove()}
function showHistory(){
  renderHistory();renderBackupStatus();
  removeHistoryNav();
  const nav=document.querySelector('.bottom-nav').cloneNode(true);
  nav.classList.add('history-bottom-nav');
  nav.querySelectorAll('.nav-item').forEach((btn,i)=>{
    btn.classList.toggle('active',i===1);
    btn.removeAttribute('id');
    btn.addEventListener('click',()=>{
      if(i===0){$('historyDialog').close();document.querySelector('.bottom-nav .nav-item:first-child').click()}
      else if(i===1){renderHistory()}
      else {$('historyDialog').close();$('navSettings').click()}
    });
  });
  $('historyDialog').querySelector('.dialog-shell').appendChild(nav);
  $('historyDialog').showModal();
  document.body.classList.add('history-open');
}
$('historyBtn').onclick=$('navHistory').onclick=showHistory;
$('closeHistory').onclick=()=>{$('historyDialog').close();document.body.classList.remove('history-open');removeHistoryNav()};
$('historyDialog').addEventListener('close',()=>{document.body.classList.remove('history-open');removeHistoryNav()});

function backupPayload(){return {app:'NutriTracker by Phantom',format:1,createdAt:new Date().toISOString(),goals,data}}
function downloadBackup(payload=backupPayload()){
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`NutriTracker-sauvegarde-${isoDate(new Date())}.json`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function createDailyLocalBackup(){
  try{
    const today=isoDate(new Date()),list=readStored('nt-backups',[]);
    if(list.some(x=>x.date===today))return;
    list.unshift({date:today,payload:backupPayload()});
    localStorage.setItem('nt-backups',JSON.stringify(list.slice(0,7)));
  }catch(e){console.warn('Sauvegarde locale indisponible',e)}
}
function renderBackupStatus(){
  const list=readStored('nt-backups',[]);
  const latest=list[0];
  $('backupStatus').textContent=latest?`Dernière copie locale : ${new Date(latest.payload.createdAt).toLocaleString('fr-FR')} · ${list.length} sauvegarde(s) conservée(s).`:'Aucune sauvegarde locale pour le moment.';
  $('backupHistory').innerHTML=list.length?`<small>Historique local : ${list.map(x=>new Date(x.date+'T12:00:00').toLocaleDateString('fr-FR')).join(' · ')}</small>`:'<small>Les sauvegardes locales sont conservées sur cet appareil.</small>';
}

$('exportBtn').onclick=()=>downloadBackup();
$('restoreBtn').onclick=()=>$('restoreFile').click();
$('restoreFile').onchange=async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!parsed||typeof parsed!=='object'||!parsed.data||typeof parsed.data!=='object'||!parsed.goals||typeof parsed.goals!=='object')throw new Error('format');
    if(!confirm('Restaurer cette sauvegarde ? Les données actuelles seront remplacées. Une copie de sécurité locale sera créée avant la restauration.'))return;
    const before=readStored('nt-backups',[]);
    before.unshift({date:isoDate(new Date()),payload:backupPayload(),reason:'Avant restauration'});
    localStorage.setItem('nt-backups',JSON.stringify(before.slice(0,7)));
    data=parsed.data;goals={...defaults,...parsed.goals};
    save();localStorage.setItem('nt-goals',JSON.stringify(goals));
    render();renderBackupStatus();alert('Sauvegarde restaurée avec succès.');
  }catch(err){alert('Impossible de lire cette sauvegarde. Vérifie que le fichier JSON provient de NutriTracker.')}
  finally{e.target.value=''}
};

$('clearBtn').onclick=()=>{if(confirm('Effacer définitivement tous les repas et objectifs enregistrés sur cet appareil ?')){data={};save();render();$('historyDialog').close()}};

// Persistent light/dark theme preference
const savedTheme=localStorage.getItem('nt-theme')||'light';
document.body.dataset.theme=savedTheme;
function syncThemeButton(){
  const dark=document.body.dataset.theme==='dark';
  $('themeBtn').textContent=dark?'☀':'☾';
  $('themeBtn').setAttribute('aria-label',dark?'Activer le thème clair':'Activer le thème sombre');
  $('themeBtn').title=dark?'Passer au thème clair':'Passer au thème sombre';
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=dark?'#101d18':'#183d32';
}
$('themeBtn').onclick=()=>{
  document.body.dataset.theme=document.body.dataset.theme==='dark'?'light':'dark';
  localStorage.setItem('nt-theme',document.body.dataset.theme);
  syncThemeButton();
};
syncThemeButton();

// Reliable update lifecycle: do not activate or reload until the user confirms.
let swRegistration=null, updatePromptShown=false, userRequestedUpdate=false, updateReloadTimer=null;
async function setupUpdates(){
  if(!('serviceWorker' in navigator)) return;
  try{
    swRegistration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
    const check=()=>swRegistration.update().catch(()=>{});
    await check();
    if(swRegistration.waiting && navigator.serviceWorker.controller) showUpdatePrompt();
    swRegistration.addEventListener('updatefound',()=>{
      const installing=swRegistration.installing;if(!installing)return;
      installing.addEventListener('statechange',()=>{
        if(installing.state==='installed' && navigator.serviceWorker.controller) showUpdatePrompt();
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(userRequestedUpdate && !window.__ntReloading){
        window.__ntReloading=true;clearTimeout(updateReloadTimer);window.location.reload();
      }
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
  }catch(e){console.log('Mise à jour indisponible',e)}
}
function showUpdatePrompt(){
  const dlg=$('updateDialog');if(!dlg || dlg.open || updatePromptShown)return;
  updatePromptShown=true;
  const btn=$('installUpdate');if(btn){btn.disabled=false;btn.textContent='Télécharger et installer'}
  dlg.showModal();
}
$('laterUpdate').onclick=()=>{if($('updateDialog').open)$('updateDialog').close();updatePromptShown=false};
$('installUpdate').onclick=async()=>{
  const btn=$('installUpdate');if(!swRegistration)return;
  btn.textContent='Préparation de l’installation…';btn.disabled=true;
  try{
    await swRegistration.update();
    if(!swRegistration.waiting && swRegistration.installing){
      const installing=swRegistration.installing;
      await new Promise(resolve=>{
        const done=()=>{if(['installed','redundant'].includes(installing.state)){installing.removeEventListener('statechange',done);resolve()}};
        installing.addEventListener('statechange',done);done();setTimeout(resolve,12000);
      });
    }
    if(!swRegistration.waiting){btn.disabled=false;btn.textContent='Réessayer l’installation';return}
    userRequestedUpdate=true;
    swRegistration.waiting.postMessage({type:'SKIP_WAITING'});
    updateReloadTimer=setTimeout(()=>{if(userRequestedUpdate&&!window.__ntReloading){window.__ntReloading=true;window.location.reload()}},6000);
  }catch(e){btn.disabled=false;btn.textContent='Réessayer l’installation';console.log('Installation impossible',e)}
};
setupUpdates();
render();

// Failsafe splash dismissal; independent from data loading and app initialization.
function dismissSplash(){const splash=document.getElementById('splash');if(splash)splash.classList.add('hide')}
window.addEventListener('DOMContentLoaded',()=>setTimeout(dismissSplash,1800),{once:true});
window.addEventListener('load',()=>setTimeout(dismissSplash,1800),{once:true});
setTimeout(dismissSplash,4000);


// Barcode scanner: camera via ZXing (Safari fallback) and product lookup via Open Food Facts.
let barcodeReader=null, barcodeControls=null, scannerActive=false;
function stopBarcodeScanner(){
  scannerActive=false;
  try{if(barcodeControls && barcodeControls.stop)barcodeControls.stop()}catch(e){}
  barcodeControls=null;
  const video=$('scannerVideo');
  if(video && video.srcObject){video.srcObject.getTracks().forEach(t=>t.stop());video.srcObject=null}
}
$('openScanner').onclick=async()=>{
  $('scannerPanel').hidden=false;
  $('scannerStatus').textContent='Ouverture de la caméra…';
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    $('scannerStatus').textContent='Caméra indisponible dans ce navigateur. Tu peux saisir le code-barres ci-dessous.';
    return;
  }
  try{
    if(!window.ZXingBrowser || !ZXingBrowser.BrowserMultiFormatReader){
      $('scannerStatus').textContent='Le module de scan n’a pas pu être chargé. Saisis le code-barres manuellement ci-dessous.';
      return;
    }
    stopBarcodeScanner();
    barcodeReader=new ZXingBrowser.BrowserMultiFormatReader();
    scannerActive=true;
    barcodeControls=await barcodeReader.decodeFromVideoDevice(undefined,'scannerVideo',(result,err)=>{
      if(result && scannerActive){
        const code=result.getText();
        $('barcodeInput').value=code;
        stopBarcodeScanner();
        lookupFoodBarcode(code);
      }
    });
    $('scannerStatus').textContent='Place le code-barres dans le cadre. Le scan se déclenche automatiquement.';
  }catch(e){
    stopBarcodeScanner();
    $('scannerStatus').textContent='Impossible d’accéder à la caméra. Vérifie l’autorisation caméra de Safari, ou saisis le code-barres manuellement.';
  }
};
$('closeScanner').onclick=()=>{stopBarcodeScanner();$('scannerPanel').hidden=true};
$('lookupBarcode').onclick=()=>lookupFoodBarcode($('barcodeInput').value);
async function lookupFoodBarcode(raw){
  const code=String(raw||'').replace(/\D/g,'');
  if(!/^\d{8,14}$/.test(code)){
    $('scannerStatus').textContent='Code invalide : saisis un code EAN de 8 à 14 chiffres.';return;
  }
  $('scannerStatus').textContent='Recherche du produit dans Open Food Facts…';
  try{
    const fields='product_name,product_name_fr,brands,nutriments,quantity,serving_size';
    const response=await fetch('https://world.openfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json?fields='+fields,{cache:'no-store'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json();
    if(data.status!==1 || !data.product)throw new Error('Produit introuvable');
    const p=data.product, n=p.nutriments||{};
    const name=(p.product_name_fr||p.product_name||'').trim();
    if(!name)throw new Error('Nom du produit manquant');
    const kcal=Number(n['energy-kcal_100g']) || (Number(n['energy_100g'])/4.184) || 0;
    const protein=Number(n.proteins_100g)||0, carbs=Number(n.carbohydrates_100g)||0, fat=Number(n.fat_100g)||0;
    if(!kcal && !protein && !carbs && !fat)throw new Error('Valeurs nutritionnelles absentes');
    stopBarcodeScanner();$('scannerPanel').hidden=true;
    foodValuesPer100=false;setFoodFormMode();
    document.querySelector('[data-tab="manual"]').click();
    $('foodName').value=name+(p.brands?' — '+p.brands:'');
    $('foodQty').value=100;setNutritionBase({kcal,protein,carbs,fat},100);
    $('searchStatus').textContent='Produit trouvé. Vérifie les valeurs pour 100 g et indique la quantité consommée.';
  }catch(e){
    $('scannerStatus').textContent=e.message==='Produit introuvable'?'Produit non trouvé dans Open Food Facts. Tu peux saisir ses valeurs manuellement.':'Impossible de récupérer les valeurs nutritionnelles. Vérifie ta connexion ou saisis-les manuellement.';
  }
}


// Sauvegarde locale automatique quotidienne (7 dernières copies).
createDailyLocalBackup();
