window.GameModules.register('routes', GM => {
  const maps = ['valley','fishing','berry','gingerbread','mountain'];
  const starts=[0,6,14,20,26];
  const region=i=>i<12?Math.floor(i/6):2+Math.floor((i-14)/6);
  const points = GM.get('progressionV9Data').VILLAGES.flatMap(v=>v.pointIds);
  points.splice(12,0,null,null);
  const needs = [[],[],[],[0],[3,1],[4,2], [],[],[],[6,7,8],[6],[9,10],[1,5,11],null,
    [],[],[],[16],[14,15],[17,18],
    [],[],[],[20],[21,23],[22,24],
    [],[],[],[],[],[26,27,28,29,30]];
  const bag = (s,i)=>s.localStores[maps[region(i)]];
  const count = (s,i)=>bag(s,i)[points[i]] || 0;
  const level = s=>s.city.districts.market?.level || 0;
  const price = s=>3*(1+level(s));
  const interval = s=>30000-Math.min(10,level(s))*2000;
  function produce(s,i,auto=false){
    const b=bag(s,i);
    if(count(s,i)>=100 || needs[i].some(j=>count(s,j)<(auto?3:1))) return false;
    needs[i].forEach(j=>bag(s,j)[points[j]]--);
    let amount=1;
    if(i<3){
      amount=(b.season||0)===i?3:2;
      b.season=((b.season||0)+1)%3;
    }
    if(i===6){
      b.casts=(b.casts||0)+1;
      amount=b.casts%4===0?6:3;
    }
    if(i===14) amount=4;
    if(i===25 || i===31){
      b.batches=(b.batches||0)+1;
      if(b.batches%3===0) amount=2;
    }
    b[points[i]]=Math.min(100,count(s,i)+amount);
    return true;
  }
  function tick(s,now){
    let changed=false;
    maps.forEach((id,m)=>{
      const b=s.localStores[id];
      if(!s.managers[id]?.enabled || !s.villages[id].unlocked || !b.lastRun) return;
      const rounds=Math.floor((now-b.lastRun)/interval(s));
      if(rounds<1) return;
      b.lastRun=now-(now-b.lastRun)%interval(s);
      for(let n=0;n<Math.min(500,rounds);n++){
        for(let j=0;j<6;j++) produce(s,starts[m]+j,true);
      }
      changed=true;
    });
    return changed;
  }
  const fish=GM.get('progressionV9Data').RECIPES.find(r=>r.id==='fish_set');
  const kitchens=[
    {id:'fish',gate:'berry',inputs:[6,7,8],seconds:fish.durationSec,stars:fish.reputation},
    {id:'patisserie',gate:'mountain',inputs:[18,20,27],seconds:120,stars:7}
  ];
  const available=(s,k)=>s.restaurants[k.id].unlocked || s.managers[k.gate]?.enabled;
  function serve(s,k,now){
    if(!kitchens.includes(k)||!available(s,k)||!Number.isSafeInteger(now)||now<=0) return false;
    const orders=s.restaurants[k.id], store=s.localStores[k.gate];
    if(store.orderEnd){
      if(store.orderEnd>now) return false;
      store.orderEnd=0;
      orders.contractsDone++;
      s.reputation+=k.stars;
    } else {
      if(k.inputs.some(i=>!count(s,i))) return false;
      k.inputs.forEach(i=>bag(s,i)[points[i]]--);
      store.orderEnd=now+k.seconds*1000;
    }
    orders.unlocked=true;
    return true;
  }
  function act(s,i,now){
    if(!Number.isInteger(i)||i<0||i>31) return false;
    const cafe=s.restaurants.roadside, b=s.localStores.valley;
    if(i!==12 && i!==13){
      const id=maps[region(i)], local=bag(s,i);
      if(!(s.villages[id].unlocked || (id==="berry" && level(s)>0)) || (local['next_'+i]||0)>now || !produce(s,i)) return false;
      local['next_'+i]=now+(i===14?12000:3000);
      s.villages[id].unlocked=true;
      if(i===starts[region(i)]+5){
        if(!s.managers[id]?.enabled || !local.lastRun){
          s.managers[id]={character:['Milo','Kuro','Momo','Mika','Yuki'][region(i)],enabled:true};
          local.lastRun=now;
        }
        if(i===5) s.villages.fishing.unlocked=true;
        else if(i===11) cafe.unlocked=true;
        else if(i<31) s.villages[maps[region(i)+1]].unlocked=true;
      }
    } else if(i===12){
      if(!cafe.unlocked) return false;
      if(b.serving){
        if(now<b.serving) return false;
        b.serving=0;
        cafe.contractsDone++;
        s.reputation+=3+Math.min(3,b.extras||0);
        b.extras=0;
        s.city.unlocked=true;
      } else {
        if(needs[i].some(j=>!count(s,j))) return false;
        needs[i].forEach(j=>bag(s,j)[points[j]]--);
        b.extras=0;
        for(const j of [19,25,31]){
          if(s.villages[maps[region(j)]].unlocked && count(s,j)){
            bag(s,j)[points[j]]--;
            b.extras++;
          }
        }
        b.serving=now+75000;
      }
    } else {
      if(!s.city.unlocked || level(s)>=10 || s.reputation+s.cityReserve<price(s)) return false;
      const reserve=Math.min(s.cityReserve,price(s));
      s.reputation-=price(s)-reserve;
      s.cityReserve-=reserve;
      s.city.reputation=s.cityReserve;
      s.villages.berry.unlocked=true;
      s.city.districts.market={unlocked:true,level:level(s)+1};
    }
    return true;
  }
  return {kitchens,available,serve,starts,region,act,tick,count,needs,price,level,maps,interval};
});
