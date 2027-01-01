window.GameModules.register('routesUI', GM => {
  const game=GM.get('routes'), core=GM.get('core');
  const strings={
    ru:['Долина|Бухта|Кафе|Площадь','Пшеница|Молоко|Томаты|Мука|Тесто|Булочка|Рыба|Рис|Нори|Суши|Копчёная рыба|Рыбный набор|Подать обед|Рынок','Нажми','Нужно','Забрать','Репутация','В запасе','Управляющий','Бонус сезона','До двойного улова','Улучшить','сек','Заказы','На складе'],
    en:['Valley|Cove|Café|Square','Wheat|Milk|Tomatoes|Flour|Dough|Bun|Fish|Rice|Nori|Sushi|Smoked fish|Fish box|Serve lunch|Market','Tap','Need','Collect','Reputation','Reserve','Manager','Season bonus','Double catch in','Upgrade','sec','Orders','In stock'],
    tr:['Vadi|Koy|Kafe|Meydan','Buğday|Süt|Domates|Un|Hamur|Çörek|Balık|Pirinç|Nori|Suşi|Füme balık|Balık kutusu|Yemek sun|Pazar','Dokun','Gerekli','Al','İtibar','Yedek','Yönetici','Mevsim bonusu','Çift ava kalan','Geliştir','sn','Siparişler','Stok']
  };
  const art=['v9/v9_valley_wheat_shed','v9/v9_valley_dairy','v9/v9_valley_garden','v9/v9_valley_mill','v9/v9_valley_bakery','v9/v9_valley_market','village/classic_fish','village/classic_rice','village/classic_nori','village/classic_sushi','village/classic_ramen','village/classic_bento','village/classic_banquet','v9/v9_valley_market'];
  art.push(...'cherry_tomato cherry_sugar cherry_milk cherry_cheese cherry_sauce cherry_pie aurora_sugar aurora_flour aurora_herb aurora_dough aurora_bun aurora_cake classic_herb classic_sugar classic_cheese classic_veggie classic_egg classic_cake'.split(' ').map(x=>'village/'+x));
  const extra={
    ru:'Сад|Пряники|Горы|Ягоды|Сахар|Молоко|Сливки|Джем|Пирог|Какао|Пряности|Мята|Тесто|Пряник|Подарок|Чай|Мёд|Сыр|Травы|Яйцо|Чайный набор|Добавки к обеду',
    en:'Garden|Gingerbread|Hills|Berries|Sugar|Milk|Cream|Jam|Pie|Cocoa|Spices|Mint|Dough|Gingerbread|Gift|Tea|Honey|Cheese|Herbs|Egg|Tea set|Lunch extras',
    tr:'Bahçe|Kurabiye|Dağlar|Meyveler|Şeker|Süt|Krema|Reçel|Turta|Kakao|Baharat|Nane|Hamur|Kurabiye|Hediye|Çay|Bal|Peynir|Otlar|Yumurta|Çay seti|Öğle ekleri'
  };
  let page=0, timer;
  const scroll=Array(7).fill(0);
  function mount(vp,toast){
    clearInterval(timer);
    const t=strings[GM.get('i18n').getLang()]||strings.en;
    const names=t[1].split('|'), titles=t[0].split('|');
    const more=(extra[GM.get('i18n').getLang()]||extra.en).split('|');
    titles.push(...more.slice(0,3));names.push(...more.slice(3,21));
    const s=core.state, valley=s.localStores.valley, cafe=s.restaurants.roadside;
    const open=()=>[true,s.villages.fishing.unlocked,cafe.unlocked,s.city.unlocked,game.level(s)>0||s.villages.berry.unlocked,s.villages.gingerbread.unlocked,s.villages.mountain.unlocked];
    if(!open()[page]) page=0;
    const root=document.createElement('section');
    root.className='v9-village';
    vp.replaceChildren(root);
    const region=[0,1,null,null,2,3,4][page];
    const village=region!==null;
    const indexes=village?Array.from({length:6},(_,i)=>game.starts[region]+i):[10+page];
    const id=game.maps[region];
    root.innerHTML='<header class="route-head"><div></div><small></small><button class="route-guide"></button></header><div class="v9-map"></div>';
    const map=root.lastChild, header=root.firstChild, guide=header.lastChild;
    map.style.aspectRatio='440 / '+[2024,1600,1100,1200,2024,2024,2024][page];
    map.style.backgroundImage=page>=4?'url(assets/village/'+['cherry','aurora','classic'][page-4]+'_valley.webp)':'url(assets/v9/v9_'+['green_valley','fishing_cove','roadside_cafe','city_square'][page]+'_bg.webp)';
    function go(p){
      if(!open()[p]) return toast(t[3]+' · '+names[[0,5,11,12,13,19,25][p]]);
      scroll[page]=vp.scrollTop;
      page=p;
      mount(vp,toast);
    }
    const tabs=titles.map((title,i)=>{
      const button=document.createElement('button');
      button.onclick=()=>go(i);
      button.setAttribute('aria-pressed',String(i===page));
      header.firstChild.append(button);
      return button;
    });
    const stock=i=>game.count(s,i);
    function missing(i){
      if(i===12 && valley.serving) return i;
      const need=game.needs[i]?.find(j=>!stock(j));
      return need===undefined?i:missing(need);
    }
    function target(){
      if(!open()[1]) return missing(5);
      if(!cafe.unlocked) return missing(11);
      for(const i of [19,25,31]){
        const m=game.region(i);
        if(open()[m+2] && !s.managers[game.maps[m]]?.enabled) return missing(i);
      }
      if(game.level(s)<10 && s.city.unlocked && s.reputation+s.cityReserve>=game.price(s)) return 13;
      return missing(12);
    }
    function locate(i){
      const p=i>=14?game.region(i)+2:i<12?Math.floor(i/6):i-10;
      if(p!==page) go(p);
      const el=vp.querySelector('[data-route="'+i+'"]');
      el?.focus({preventScroll:true});
      el?.scrollIntoView({block:'center'});
    }
    const readyKitchen=now=>game.kitchens.findIndex(k=>{
      const end=s.localStores[k.gate].orderEnd;
      return end && end<=now;
    });
    guide.onclick=()=>{
      const n=readyKitchen(Date.now());
      if(n<0) return locate(target());
      if(page!==2) go(2);
      const el=vp.querySelector('[data-kitchen="'+game.kitchens[n].id+'"]');
      el.focus({preventScroll:true});
      el.scrollIntoView({block:'center'});
    };
    const cat=document.createElement('img');
    cat.className='v9-manager';cat.alt='';cat.style.top=village?'13%':'47%';
    map.append(cat);
    const venues=({ru:['Рыбная лавка','Кондитерская'],en:['Fish market','Patisserie'],tr:['Balık pazarı','Pastane']})[GM.get('i18n').getLang()] || ['Fish market','Patisserie'];
    const kitchens=page===2?game.kitchens.map((k,n)=>{
      const button=document.createElement('button');
      button.className='route-kitchen';
      button.dataset.kitchen=k.id;
      button.style.top=(49+n*24)+'%';
      button.innerHTML='<img alt="" src="assets/village/classic_'+(n?'cake':'sushi')+'.webp"><strong></strong><span></span>';
      button.querySelector('strong').textContent=venues[n]+' · +'+k.stars+' ★';
      const store=s.localStores[k.gate];
      button.onclick=()=>{
        refresh();
        if(!game.available(s,k)) return locate(target());
        const need=k.inputs.find(i=>!stock(i));
        if(!store.orderEnd && need!==undefined) return locate(missing(need));
        const collecting=!!store.orderEnd;
        if(game.serve(s,k,Date.now())){
          core.saveGame();
          core.playSfx('region');
          if(collecting) toast(venues[n]+' +'+k.stars+' ★');
          refresh();
        }
      };
      map.append(button);
      return now=>{
        const left=Math.ceil((store.orderEnd-now)/1000);
        button.disabled=left>0;
        button.lastChild.textContent=!game.available(s,k)?'🔒 '+t[3]+' · '+names[n?31:19]:
          store.orderEnd?(left>0?'◷ '+left+' '+t[11]:t[4]):
          k.inputs.map(i=>names[i]+(stock(i)?' ✓':' ×1')).join(' · ')+' · '+k.seconds+' '+t[11];
      };
    }):[];
    const buttons=indexes.map((i,k)=>{
      const btn=document.createElement('button');
      btn.className='v9-building';btn.dataset.route=i;
      btn.style.top=(village?6+k*15:19)+'%';
      btn.style.left=(page===1?29:village?(k%2?70:30):50)+'%';
      btn.innerHTML='<img alt="" src="assets/'+art[i]+'.webp"><span></span>';
      btn.onclick=()=>{
        refresh();
        if(missing(i)!==i) return locate(missing(i));
        const first = !s.managers[id]?.enabled;
        if(!game.act(s,i,Date.now())) return;
        core.saveGame();
        core.playSfx('region');
        if(first && village && k===5) toast(t[7]+' · '+s.managers[id].character+' ✓');
        refresh();
      };
      map.append(btn);
      return btn;
    });
    function refresh(){
      if(!root.isConnected || s!==core.state){clearInterval(timer);return;}
      const now=Date.now();
      if(game.tick(s,now)) core.saveGame();
      kitchens.forEach(update=>update(now));
      const next=target();
      tabs.forEach((b,i)=>b.textContent=(i===2 && readyKitchen(now)>=0?'✓ ':'')+(open()[i]?'':'🔒')+titles[i]);
      const manager=s.managers[id];
      const bonus=valley.serving?valley.extras||0:[19,25,31].filter(i=>stock(i)).length;
      const reward=' +'+(3+bonus)+' ★';
      const info=page>=4?more[21]+' · '+names[indexes[5]]+' +1 ★':page===0?t[8]+' · '+names[valley.season||0]:page===1?t[9]+' · '+(4-(s.localStores.fishing.casts||0)%4):t[5]+' '+s.reputation+' · '+t[6]+' '+s.cityReserve+' · '+t[12]+' '+Object.values(s.restaurants).reduce((sum,r)=>sum+r.contractsDone,0);
      header.children[1].textContent=info+(manager?.enabled?' · '+manager.character+' '+game.interval(s)/1000+' '+t[11]:'');
      const pose=manager?.enabled || (page===2 && valley.serving)?'work':'idle';
      if(cat.dataset.pose!==pose){cat.src='assets/v9/v9_manager_'+pose+'.webp';cat.dataset.pose=pose;}
      const time=end=>Math.ceil((end-now)/1000)+' '+t[11];
      const ready=readyKitchen(now);
      guide.textContent=ready>=0?t[4]+' · '+venues[ready]+' +'+game.kitchens[ready].stars+' ★':next===12 && valley.serving?(valley.serving>now?'◷ '+time(valley.serving):t[4]+reward):'➜ '+t[2]+' · '+names[next];
      indexes.forEach((i,k)=>{
        const btn=buttons[k], end=s.localStores[id]?.['next_'+i];
        const ingredients=game.needs[i]?.map(j=>names[j]+' ×1').join(' + ');
        let caption;
        if(i===13) caption=names[i]+' '+game.level(s)+'/10 · '+(game.level(s)>=10?'✓':t[10]+' −'+game.price(s)+' ★ → '+(game.interval(s)/1000-2)+' '+t[11]);
        else if(i===12 && valley.serving) caption=valley.serving>now?'◷ '+time(valley.serving):t[4]+reward;
        else caption=names[i]+(village?' · '+stock(i)+'/100':reward)+'\n'+(end>now?time(end):missing(i)!==i?t[3]+' · '+names[missing(i)]:ingredients||'');
        btn.lastChild.textContent=caption;
        btn.classList.toggle('route-next',i===next);
        btn.disabled=i===13?(game.level(s)>=10||s.reputation+s.cityReserve<game.price(s)):i===12?valley.serving>now:end>now||stock(i)>=100;
      });
    }
    refresh();vp.scrollTop=scroll[page];timer=setInterval(refresh,1000);
  }
  return {mount};
});
