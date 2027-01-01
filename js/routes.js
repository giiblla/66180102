window.GameModules.register('routes', GM => {
  const maps = ['valley','fishing'];
  const points = GM.get('progressionV9Data').VILLAGES.slice(0,2).flatMap(v=>v.pointIds);
  const needs = [[],[],[],[0],[3,1],[4,2], [],[],[],[6,7,8],[6],[9,10],[1,5,11]];
  const bag = (s,i)=>s.localStores[maps[Math.floor(i/6)]];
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
        for(let j=0;j<6;j++) produce(s,m*6+j,true);
      }
      changed=true;
    });
    return changed;
  }
  function act(s,i,now){
    if(!Number.isInteger(i)||i<0||i>13) return false;
    const cafe=s.restaurants.roadside, b=s.localStores.valley;
    if(i<12){
      const id=maps[Math.floor(i/6)], local=bag(s,i);
      if(!s.villages[id].unlocked || (local['next_'+i]||0)>now || !produce(s,i)) return false;
      local['next_'+i]=now+3000;
      if(i===5||i===11){
        if(!s.managers[id]?.enabled || !local.lastRun){
          s.managers[id]={character:i===5?'Milo':'Kuro',enabled:true};
          local.lastRun=now;
        }
        if(i===5) s.villages.fishing.unlocked=true;
        else cafe.unlocked=true;
      }
    } else if(i===12){
      if(!cafe.unlocked) return false;
      if(b.serving){
        if(now<b.serving) return false;
        b.serving=0;
        cafe.contractsDone++;
        s.reputation+=3;
        s.city.unlocked=true;
      } else {
        if(needs[i].some(j=>!count(s,j))) return false;
        needs[i].forEach(j=>bag(s,j)[points[j]]--);
        b.serving=now+75000;
      }
    } else {
      if(!s.city.unlocked || level(s)>=10 || s.reputation+s.cityReserve<price(s)) return false;
      const reserve=Math.min(s.cityReserve,price(s));
      s.reputation-=price(s)-reserve;
      s.cityReserve-=reserve;
      s.city.reputation=s.cityReserve;
      s.city.districts.market={unlocked:true,level:level(s)+1};
    }
    return true;
  }
  return {act,tick,count,needs,price,level,maps,interval};
});
