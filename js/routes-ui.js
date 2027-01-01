window.GameModules.register('routesUI', GM => {
  const game=GM.get('routes'), core=GM.get('core');
  const strings={
    ru:['Долина|Бухта|Кафе|Площадь','Пшеница|Молоко|Томаты|Мука|Тесто|Булочка|Рыба|Рис|Нори|Суши|Копчёная рыба|Рыбный набор|Подать обед|Рынок','Нажми','Нужно','Забрать','Репутация','В запасе','Управляющий','Бонус сезона','До двойного улова','Улучшить','сек','Заказы','На складе'],
    en:['Valley|Cove|Café|Square','Wheat|Milk|Tomatoes|Flour|Dough|Bun|Fish|Rice|Nori|Sushi|Smoked fish|Fish box|Serve lunch|Market','Tap','Need','Collect','Reputation','Reserve','Manager','Season bonus','Double catch in','Upgrade','sec','Orders','In stock'],
    tr:['Vadi|Koy|Kafe|Meydan','Buğday|Süt|Domates|Un|Hamur|Çörek|Balık|Pirinç|Nori|Suşi|Füme balık|Balık kutusu|Yemek sun|Pazar','Dokun','Gerekli','Al','İtibar','Yedek','Yönetici','Mevsim bonusu','Çift ava kalan','Geliştir','sn','Siparişler','Stok']
  };
  const art=['v9/v9_valley_wheat_shed','v9/v9_valley_dairy','v9/v9_valley_garden','v9/v9_valley_mill','v9/v9_valley_bakery','v9/v9_valley_market','village/classic_fish','village/classic_rice','village/classic_nori','village/classic_sushi','village/classic_ramen','village/classic_bento','village/classic_banquet','v9/v9_valley_market'];
  let page=0, timer;
  const scroll=[0,0,0,0];
  function mount(vp,toast){
    clearInterval(timer);
    const t=strings[GM.get('i18n').getLang()]||strings.en;
    const names=t[1].split('|'), titles=t[0].split('|');
    const s=core.state, valley=s.localStores.valley, cafe=s.restaurants.roadside;
    const open=()=>[true,s.villages.fishing.unlocked,cafe.unlocked,s.city.unlocked];
    if(!open()[page]) page=0;
    const root=document.createElement('section');
    root.className='v9-village';
    vp.replaceChildren(root);
    const indexes=page<2?Array.from({length:6},(_,i)=>6*page+i):[10+page];
    const id=game.maps[page];
    root.innerHTML='<header class="route-head"><div></div><small></small><button class="route-guide"></button></header><div class="v9-map"></div>';
    const map=root.lastChild, header=root.firstChild, guide=header.lastChild;
    map.style.aspectRatio='440 / '+[2024,1600,1100,1200][page];
    map.style.backgroundImage='url(assets/v9/v9_'+['green_valley','fishing_cove','roadside_cafe','city_square'][page]+'_bg.webp)';
    function go(p){
      if(!open()[p]) return toast(t[3]+' · '+names[[0,5,11,12][p]]);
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
      if(game.level(s)<10 && s.city.unlocked && s.reputation+s.cityReserve>=game.price(s)) return 13;
      return missing(12);
    }
    function locate(i){
      const p=i<12?Math.floor(i/6):i-10;
      if(p!==page) go(p);
      const el=vp.querySelector('[data-route="'+i+'"]');
      el?.focus({preventScroll:true});
      el?.scrollIntoView({block:'center'});
    }
    guide.onclick=()=>locate(target());
    const cat=document.createElement('img');
    cat.className='v9-manager';cat.alt='';cat.style.top=page<2?'13%':'47%';
    map.append(cat);
    const buttons=indexes.map((i,k)=>{
      const btn=document.createElement('button');
      btn.className='v9-building';btn.dataset.route=i;
      btn.style.top=(page<2?6+k*15:19)+'%';
      btn.style.left=(page===1?29:page===0?(k%2?70:30):50)+'%';
      btn.innerHTML='<img alt="" src="assets/'+art[i]+'.webp"><span></span>';
      btn.onclick=()=>{
        refresh();
        if(missing(i)!==i) return locate(missing(i));
        const first = !s.managers[id]?.enabled;
        if(!game.act(s,i,Date.now())) return;
        core.saveGame();
        core.playSfx('region');
        if(first && (i===5||i===11)) toast(t[7]+' · '+s.managers[id].character+' ✓');
        refresh();
      };
      map.append(btn);
      return btn;
    });
    function refresh(){
      if(!root.isConnected || s!==core.state){clearInterval(timer);return;}
      const now=Date.now();
      if(game.tick(s,now)) core.saveGame();
      const next=target();
      tabs.forEach((b,i)=>b.textContent=(open()[i]?'':'🔒')+titles[i]);
      const manager=s.managers[id];
      const info=page===0?t[8]+' · '+names[valley.season||0]:page===1?t[9]+' · '+(4-(s.localStores.fishing.casts||0)%4):t[5]+' '+s.reputation+' · '+t[6]+' '+s.cityReserve+' · '+t[12]+' '+cafe.contractsDone;
      header.children[1].textContent=info+(manager?.enabled?' · '+manager.character+' '+game.interval(s)/1000+' '+t[11]:'');
      const pose=manager?.enabled || (page===2 && valley.serving)?'work':'idle';
      if(cat.dataset.pose!==pose){cat.src='assets/v9/v9_manager_'+pose+'.webp';cat.dataset.pose=pose;}
      const time=end=>Math.ceil((end-now)/1000)+' '+t[11];
      guide.textContent=next===12 && valley.serving?(valley.serving>now?'◷ '+time(valley.serving):t[4]+' +3 ★'):'➜ '+t[2]+' · '+names[next];
      indexes.forEach((i,k)=>{
        const btn=buttons[k], end=s.localStores[id]?.['next_'+i];
        const ingredients=game.needs[i]?.map(j=>names[j]+' ×1').join(' + ');
        let caption;
        if(i===13) caption=names[i]+' '+game.level(s)+'/10 · '+(game.level(s)>=10?'✓':t[10]+' −'+game.price(s)+' ★ → '+(game.interval(s)/1000-2)+' '+t[11]);
        else if(i===12 && valley.serving) caption=valley.serving>now?'◷ '+time(valley.serving):t[4]+' +3 ★';
        else caption=names[i]+(i<12?' · '+stock(i)+'/100':' +3 ★')+'\n'+(end>now?time(end):missing(i)!==i?t[3]+' · '+names[missing(i)]:ingredients||'');
        btn.lastChild.textContent=caption;
        btn.classList.toggle('route-next',i===next);
        btn.disabled=i===13?(game.level(s)>=10||s.reputation+s.cityReserve<game.price(s)):i===12?valley.serving>now:end>now||stock(i)>=100;
      });
    }
    refresh();vp.scrollTop=scroll[page];timer=setInterval(refresh,1000);
  }
  return {mount};
});
