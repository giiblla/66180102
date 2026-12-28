window.GameModules.register("ui", (GM) => {
  const core = GM.get("core");
  const data = GM.get("data");
  const i18n = GM.get("i18n");
  const svg = GM.get("svg");
  const sdk = GM.get("sdk");

  const COIN_HTML = `<span class="ico-coin" aria-hidden="true"></span>`;
  const BOX_HTML = `<span class="ico-inline ico-box" aria-hidden="true"></span>`;
  const STAR_HTML = `<span class="ico-inline ico-star" aria-hidden="true"></span>`;
  const LOCK_HTML = `<span class="ico-inline ico-lock" aria-hidden="true"></span>`;
  const PAW_HTML = `<img class="ui-ico ui-ico-sm" src="assets/cottage/paw.svg" alt="" aria-hidden="true" />`;
  const CHART_HTML = `<img class="ui-ico ui-ico-sm" src="assets/cottage/chart.svg" alt="" aria-hidden="true" />`;
  const FAIR_HTML = `<img class="ui-ico ui-ico-sm" src="assets/cottage/fair.svg" alt="" aria-hidden="true" />`;
  const ORDERS_HTML = `<img class="ui-ico ui-ico-sm" src="assets/cottage/orders.svg" alt="" aria-hidden="true" />`;
  const GIFT_HTML = `<img class="ui-ico ui-ico-sm" src="assets/cottage/gift.svg" alt="" aria-hidden="true" />`;
  function locName(o) { const l = i18n.getLang(); return l === "ru" ? o.nameRu : (l === "tr" && o.nameTr ? o.nameTr : o.nameEn); }
  function locDesc(o) { const l = i18n.getLang(); return l === "ru" ? o.descRu : (l === "tr" && o.descTr ? o.descTr : o.descEn); }
  function fmtTimer(sec) {
    const total = Math.max(0, Math.floor(sec || 0));
    const l = i18n.getLang();
    const hU = l === "ru" ? "ч" : (l === "tr" ? "sa" : "h");
    const mU = l === "ru" ? "м" : (l === "tr" ? "dk" : "m");
    const sU = l === "ru" ? "с" : (l === "tr" ? "sn" : "s");
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const rem = total % 60;
    if (h > 0) return m > 0 ? `${h}${hU} ${m}${mU} ${String(rem).padStart(2, "0")}${sU}` : `${h}${hU} ${String(rem).padStart(2, "0")}${sU}`;
    if (m > 0) return `${m}${mU} ${String(rem).padStart(2, "0")}${sU}`;
    return `${rem}${sU}`;
  }


  function renderReqChipsHtml(z) {
    const entries = Object.entries(core.recipeFor(z) || {});
    if (!entries.length) return "";
    return `<div class="req-chips">${entries.map(([k, v]) => {
      const rz = data.getZone(k);
      const have = core.state.stock[k] || 0;
      const ok = have >= v;
      return `<button type="button" class="req-chip ${ok ? "ok" : "miss"}" data-req-goto="${k}">
        <span>${rz ? product(rz) : ""}</span>
        <span>${core.zoneName(k)}</span>
        <span class="req-chip-count">${have}/${v}</span>
      </button>`;
    }).join("")}</div>`;
  }

  function getCatVideoForZone(zoneId) {
    if (zoneId === "fish" || zoneId === "nori") return "assets/cat_fisher_loop.mp4";
    if (["cheese", "bun", "sushi", "pizza", "ramen", "cake", "gelato", "bento", "banquet"].includes(zoneId)) {
      return "assets/cat_harvest_loop.mp4";
    }
    return "assets/cat_chef_loop.mp4";
  }

  const FARM_ART_ZONES = new Set(["milk", "fish", "rice", "nori", "cheese", "bun", "sushi", "pizza", "ramen", "cake"]);
  const ISLAND_ART_ZONES = new Set(["matcha", "cocoa", "berry", "gelato", "bento", "banquet"]);

  let activeTab = "map";
  let activeZoneId = null;
  let helperTargetZone = null;
  let buyMult = 1;
  let sceneCache = null;
  let activeModal = null;
  const headerCache = {};

  const $ = (id) => document.getElementById(id);

  function showNoAdsHintChip() {
    const s = core.state;
    const isTg = sdk && typeof sdk.isTelegram === "function" && sdk.isTelegram();
    if (!s || s.noAds || (!isTg && !GM.isDebug)) return;
    if (typeof core.triggerShopHighlight === "function") core.triggerShopHighlight("ad_limit", true);
    updateHeader();
    const strip = $("status-strip");
    if (!strip || $("no-ads-hint-chip")) return;
    const chip = document.createElement("button");
    chip.id = "no-ads-hint-chip";
    chip.type = "button";
    chip.className = "status-chip no-ads-chip";
    chip.textContent = i18n.t("no_ads_hint");
    chip.onclick = () => { chip.remove(); openShopModal(); };
    strip.appendChild(chip);
    setTimeout(() => { if (chip.parentNode) chip.remove(); }, 10000);
  }

  function showAdError(reason) {
    if (reason === "cooldown") { showToast(i18n.t("ad_cooldown")); showNoAdsHintChip(); }
    else if (reason === "daily_limit") { showToast(i18n.t("ad_daily_limit")); showNoAdsHintChip(); }
    else showToast(i18n.t("ad_unavailable"));
  }

  function showToast(text) {
    const root = $("toast-root");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    root.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  function applyStaticI18n() {
    document.documentElement.lang = i18n.getLang();
    document.querySelectorAll("[data-i18n]").forEach(el => {
      el.textContent = i18n.t(el.getAttribute("data-i18n"));
    });
    document.title = i18n.t("app_title");
    const titles = {
      "btn-calendar": i18n.t("calendar_title"),
      "btn-lab": i18n.t("lab_title"),
      "btn-collection": i18n.t("col_title"),
      "btn-leaderboard": i18n.t("lb_title"),
      "btn-settings": i18n.t("settings_title")
    };
    Object.entries(titles).forEach(([id, txt]) => {
      const el = $(id);
      if (el) { el.title = txt; el.setAttribute("aria-label", txt); }
    });
    const navAria = { map: "nav_map", upgrades: "nav_upgrades", market: "nav_market", orders: "nav_orders", tech: "nav_tech", fair: "nav_fair" };
    document.querySelectorAll("#bottom-nav .nav-btn[data-tab]").forEach(btn => {
      const k = navAria[btn.dataset.tab];
      if (k) btn.setAttribute("aria-label", i18n.t(k));
    });
    const blClose = $("boot-log-close");
    if (blClose) blClose.setAttribute("aria-label", i18n.t("close_log"));
    const cp = document.querySelector(".coin-pill");
    if (cp) cp.title = i18n.t("coin_title");
    const pp = $("hdr-paw-wrap");
    if (pp) pp.title = i18n.t("paw_title");
    const blt = document.querySelector(".boot-log-head span");
    if (blt) blt.textContent = i18n.t("boot_log_title");
    const blc = $("boot-log-copy");
    if (blc) blc.textContent = i18n.t("copy_btn");
    const bs = $("btn-shop");
    if (bs) {
      bs.title = i18n.t("shop_title");
      bs.setAttribute("aria-label", i18n.t("shop_title"));
      bs.classList.remove("hidden");
    }
  }

  function switchTab(tab, zoneId = null) {
    const prevTab = activeTab;
    activeTab = tab;
    activeZoneId = zoneId;
    sceneCache = null;
    if (prevTab !== tab && tab !== "zone" && sdk && typeof sdk.showInterstitial === "function") {
      sdk.showInterstitial();
    }
    document.querySelectorAll(".nav-btn").forEach(b => {
      const isActive = b.dataset.tab === tab;
      b.classList.toggle("active", isActive);
      if (isActive) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    renderViewport();
  }

  function setCachedText(id, text) {
    if (headerCache[id] === text) return;
    headerCache[id] = text;
    const el = $(id);
    if (el) el.textContent = text;
  }

  function openMapBonus() {
    const event = core.activeEvent;
    if (!event || event.pending) return;
    const s = core.state;
    if (s.noAds) { core.claimMapEvent(event); return; }
    const passes = s.bonusPasses;
    const reward = event.kind === 'fish' ? '+' + core.fmt(Math.max(120, Math.round(s.runEarned * .08))) + ' ' + COIN_HTML
      : escapeHtml(i18n.t(event.kind === 'airship' ? 'ev_toast_income' : 'ev_toast_speed'));
    openModal(i18n.t('ev_' + event.kind), `<div class="moon-options bonus-choices">
      <strong>${reward}</strong><small>${i18n.t('passes')} · ${passes}　◆ ${s.crystals}</small>
      <button id="bonus-ad" class="btn btn-green">▶ ${i18n.t('bonus_video')}</button>
      <button id="bonus-pass" class="btn btn-amber" ${!passes && !s.crystals?'disabled':''}>${i18n.t(passes?'pass_use':'pass_buy')}</button>
    </div>`, 'map_bonus');
    const choose = method => {
      closeModal();
      core.claimMapEvent(event, method, showAdError);
    };
    $('bonus-ad').onclick = () => choose('ad');
    $('bonus-pass').onclick = () => choose(passes ? 'pass' : 'exchange');
  }

  function updateHeader() {
    const s = core.state;
    setCachedText("hdr-coins", core.fmt(s.coins));
    const pw = $("hdr-paw-wrap");
    if (s.totalGoldenPaws > 0 || core.getPendingPaws() > 0) {
      pw.classList.remove("hidden");
      setCachedText("hdr-paws", core.fmt(s.goldenPaws));
    } else {
      pw.classList.add("hidden");
    }
    const sfw = $("hdr-sf-wrap");
    if (sfw) {
      core.harvestCrystals();
      const app = $('app');
      if (app.dataset.theme !== s.theme) app.dataset.theme = s.theme;
      const timer = $('moon-timer');
      if (timer) core.phases().forEach((value,i)=>{
        const btn = document.querySelector('[data-phase="'+i+'"]');
        if (!btn) return;
        btn.parentElement.querySelector('progress').value = value;
        btn.disabled = s.stages[i]>=3 || s.crystals<2*(1+s.stages[i]);
      });
      if (timer) timer.textContent = fmtTimer((s.crystalSince + core.crystalPeriod - Date.now()) / 1000);
      if (s.crystals || s.activeMapRegion === 'winter_yard' || s.activeMapRegion === 'winter_greenhouse') {
        sfw.title = i18n.t('moon');
        sfw.classList.remove("hidden");
        setCachedText("hdr-sf", String(s.crystals));
      } else {
        sfw.classList.add("hidden");
      }
    }
    $("dot-calendar").classList.toggle("hidden", !core.canClaimCalendar());
    const labReady = s.labSlots.some(sl => sl && Date.now() >= sl.endsAt);
    $("dot-lab").classList.toggle("hidden", !labReady);
    if ($("dot-shop")) $("dot-shop").classList.toggle("hidden", !(s && s.shopHighlight));
    $("nav-fair").classList.toggle("glow", core.getPendingPaws() > 0);

    const ev = core.getRotatingEvent();
    const ec = $("event-chip");
    ec.classList.remove("hidden");
    const bonus = activeTab === 'map' && core.activeEvent;
    ec.disabled = !bonus;
    if (bonus && !ec.onclick) ec.parentElement.scrollLeft = 0;
    ec.onclick = bonus ? openMapBonus : null;
    const title = s.theme !== 'classic' && (ev.zone || ev.zones)
      ? (ev.zones || [ev.zone]).map(core.zoneName).join(' + ') + ' ×' + ev.mult : i18n.t('events.' + ev.id);
    setCachedText('event-chip', bonus ? i18n.t('ev_' + bonus.kind) : '🎉 ' + title);

    if (typeof core.getSeasonalEventState === "function") {
      const es = core.getSeasonalEventState();
      const strip = $("status-strip");
      let secChip = $("seasonal-event-chip");
      let yardChip = $("winter-yard-chip");
      if (es && es.event && strip) {
        if (!secChip) {
          secChip = document.createElement("button");
          secChip.id = "seasonal-event-chip";
          secChip.type = "button";
          secChip.className = "status-chip seasonal-event-chip";
          secChip.onclick = () => openSeasonalEventModal();
          if (ec && ec.nextSibling) strip.insertBefore(secChip, ec.nextSibling);
          else strip.appendChild(secChip);
        }
        const evIcon = es.event.icon || "🎄";
        const evTitle = locEventField(es.event.title) || i18n.t("ev_seasonal_badge");
        const evTheme = es.event.theme || {};
        if (evTheme.chipBg) secChip.style.background = evTheme.chipBg;
        if (evTheme.chipBorder) secChip.style.borderColor = evTheme.chipBorder;
        if (evTheme.chipText) secChip.style.color = evTheme.chipText;
        const previewTag = es.isPreview ? ` · ${i18n.t("ev_preview_badge")}` : "";
        const label = `${evIcon} ${evTitle}${previewTag}`;
        const chipKey = `${es.event.id}:${label}:${es.hasUnclaimed ? 1 : 0}`;
        if (headerCache.seasonalChip !== chipKey) {
          headerCache.seasonalChip = chipKey;
          secChip.innerHTML = `${escapeHtml(label)}${es.hasUnclaimed ? ' <span class="seasonal-event-dot" aria-hidden="true"></span>' : ""}`;
          secChip.setAttribute("aria-label", label);
        }
        secChip.classList.remove("hidden");

        if (es.event.winterBakery) {
          if (!yardChip) {
            yardChip = document.createElement("button");
            yardChip.id = "winter-yard-chip";
            yardChip.type = "button";
            yardChip.className = "status-chip seasonal-event-chip seasonal-event-chip-yard";
            yardChip.onclick = () => { core.state.activeMapRegion = "winter_yard"; core.saveGame(); switchTab("map"); };
            if (secChip.nextSibling) strip.insertBefore(yardChip, secChip.nextSibling);
            else strip.appendChild(yardChip);
          }
          const yardLabel = `${i18n.t("ev_open_bakery")}`;
          if (headerCache.yardChip !== yardLabel) {
            headerCache.yardChip = yardLabel;
            yardChip.textContent = yardLabel;
            yardChip.setAttribute("aria-label", yardLabel);
          }
          yardChip.classList.remove("hidden");
        } else if (yardChip) {
          yardChip.classList.add("hidden");
        }
      } else {
        if (secChip) secChip.classList.add("hidden");
        if (yardChip) yardChip.classList.add("hidden");
      }
    }

    const bc = $("boost-chips");
    const now = Date.now();
    let chips = "";
    if (s.activeBoosts.incomeUntil > now) {
      chips += `<span class="boost-chip">💰×2 ${fmtTimer(Math.ceil((s.activeBoosts.incomeUntil - now) / 1000))}</span>`;
    }
    if (s.activeBoosts.speedUntil > now) {
      chips += `<span class="boost-chip">⚡×2 ${fmtTimer(Math.ceil((s.activeBoosts.speedUntil - now) / 1000))}</span>`;
    }
    if (headerCache.boostChips !== chips) {
      headerCache.boostChips = chips;
      bc.innerHTML = chips;
    }

    const ob = $("onboarding-banner");
    if (s.onboardStep >= 1 && s.onboardStep <= 3) {
      ob.classList.remove("hidden");
      const targetKey = `${s.onboardStep}:${i18n.getLang()}`;
      if (ob.dataset.renderedKey !== targetKey) {
        ob.dataset.renderedKey = targetKey;
        ob.innerHTML = `<span>${i18n.t("onboard_" + s.onboardStep)}</span><button id="ob-skip" type="button">${i18n.t("done")}</button>`;
      }
    } else {
      ob.classList.add("hidden");
      ob.dataset.renderedKey = "";
    }
  }

  function renderViewport() {
    const vp = $("viewport");
    vp.innerHTML = "";
    if (activeTab === "map") renderMap(vp);
    else if (activeTab === "zone" && activeZoneId) renderZone(vp, activeZoneId);
    else if (activeTab === "upgrades") renderUpgrades(vp);
    else if (activeTab === "market") renderMarket(vp);
    else if (activeTab === "orders") renderOrders(vp);
    else if (activeTab === "tech") renderTech(vp);
    else if (activeTab === "fair") renderFair(vp);
  }

  const themed = z => z.region === 'farm' && core.state.theme !== 'classic';
  const art = z => {
    const theme = themed(z) ? core.state.theme : 'classic';
    return 'assets/fresh/' + theme + '_' + z.id + '.webp';
  };
  const handmadeArt = z => {
    const theme = themed(z) ? core.state.theme : 'classic';
    return 'assets/fresh/handmade_' + theme + '_' + z.id + '.webp';
  };
  const product = z => '<img class="product" alt="" src="' + handmadeArt(z) + '">';
  const signProduct = z => {
    const theme = themed(z) ? core.state.theme : 'classic';
    return '<img class="product" alt="" src="assets/fresh/handmade_' + theme + '_' + z.id + '.webp">';
  };
  const plots = [[105,124],[336,169],[91,301],[322,346],[105,478],[336,523],[91,655],[322,700],[105,832],[336,877],[91,1009],[322,1054],[105,1186],[336,1231],[91,1363],[322,1408],[105,1540],[336,1585],[91,1717],[322,1762],[105,1894],[113,129],[334,176],[92,308],[323,354],[112,480],[343,533]];
  const farmSize = () => data.ZONES.filter(z=>z.region === "farm").length;
  const coatImage = id => `assets/village/${id}_work.svg`;
  // Each pair of lots shares one street on the original 440-unit artwork.
  function streetPoint(i, island, lanes) {
    const lane = Math.floor(i / 2) % lanes;
    const row = Math.floor(i / (2 * lanes)) * 2 + i % 2;
    const [x,y] = plots[row + (island ? farmSize() : 0)];
    return [lane * 440 + x, y, lane * 440 + 220 + Math.round(Math.sin(row * 1.5)*16)];
  }
  function deliver(z) {
    const town = $('village');
    const target = $('map-location-' + z.id);
    if (!town || !target || !target.animate || document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (town.querySelectorAll('.porter').length >= 5) return;
    const inputs = Object.keys(core.recipeFor(z));
    const trip = Number(target.dataset.trip || 0);
    const item = data.getZone(inputs[trip % inputs.length]);
    if (!item) return;
    target.dataset.trip = trip+1;
    const source = $('map-location-' + item.id);
    const start = source ? Number(source.dataset.plot) : -1;
    const end = Number(target.dataset.plot);
    const lanes = Number(town.dataset.lanes);
    const point = i => streetPoint(i,z.region === 'island',lanes);
    const [x,y,road] = point(end);
    const [sx,sy,from] = start < 0 ? [road,0,road] : point(start);
    const points = [[sx+(sx<from?30:-30),sy-7],[from,sy]];
    if (Math.abs(from-road)>220) points.push([from,12],[road,12]);
    else if(start>=0) {
      const step = start<end ? 1 : -1;
      for(let j=start+step;j!==end && start!==end;j+=step){
        const [,py,px]=point(j);
        if(Math.abs(px-road)<220) points.push([px,py]);
      }
    }
    points.push([road,y],[x+(x<road?30:-30),y-7]);
    const runner = document.createElement('span');
    runner.className = 'porter';
    runner.setAttribute('aria-hidden','true');
    runner.innerHTML = `<img alt="" src="${coatImage(core.state.coat).replace('_work','_walk')}">`+product(item);
    town.appendChild(runner);
    const lengths = [0];
    for(let i=1;i<points.length;i++) lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
    const length = lengths.at(-1);
    const walk = runner.animate(points.map(([x,y],i)=>({
      offset:lengths[i]/length, left:x/(4.4*lanes)+'%', top:y*100/Number(town.dataset.height)+'%'
    })),{duration:Math.min(8500,length*12),easing:'linear'});
    walk.oncancel = () => runner.remove();
    walk.onfinish = () => {
      if (target.isConnected) {
        const cargo = runner.querySelector('.product');
        target.appendChild(cargo);
        cargo.classList.add('handoff');
        const drop = cargo.animate([{transform:'translateY(0)'},{transform:'translateY(-28px) scale(1.3)'},{transform:'translateY(-15px) scale(.5)',opacity:0}],550);
        drop.oncancel = drop.onfinish = () => cargo.remove();
      }
      runner.remove();
    };
  }

  let villageObserver;
  function renderVillage(vp,list,island) {
    const s = core.state;
    const theme = island ? 'island' : s.theme;
    const h = island ? 648 : 2024;
    const town = document.createElement('section');
    town.id = 'village';
    town.dataset.height = h;
    town.dataset.coat = s.coat;
    town.style.aspectRatio = '440 / '+h;
    town.style.backgroundImage = 'url(assets/village/'+theme+(island?'':'_valley')+'.webp)';
    town.setAttribute('aria-label',i18n.t(island?'region_island':'region_farm'));
    list.forEach((z,i)=>{
      const [x,y] = plots[i+(island?farmSize():0)];
      const zs = s.zones[z.id];
      const plot = document.createElement('div');
      plot.id = 'map-location-'+z.id;
      plot.className = 'plot'+(zs.unlocked?'':' unbuilt');
      plot.dataset.plot = i;
      plot.dataset.job = z.tier;
      plot.style.left = x/4.4+'%';
      plot.style.top = (y-120)*100/h+'%';
      plot.innerHTML = `<button class="premises" type="button">
        <img class="cottage" src="assets/village/${theme}_${z.id}.webp?v=8.43" alt="">
        <span class="sign"><b>${escapeHtml(core.zoneName(z.id))}</b>
        ${zs.unlocked ? `<small>${i18n.t('lvl')} ${zs.level} · ${BOX_HTML} <span id="count-${z.id}">${s.stock[z.id] || 0}</span></small><i><em id="mp-${z.id}"></em></i>` : `<small>${LOCK_HTML} ${core.fmt(z.unlockCost)} ${COIN_HTML}</small>`}</span></button>
        ${zs.unlocked ? `<span class="smoke"></span><button type="button" class="artisan" aria-label="${escapeHtml(i18n.t('help_cat')+' · '+core.zoneName(z.id))}"><img alt="" src="${coatImage(s.coat)}"></button>`:''}`;
      plot.querySelector('.premises').onclick = () => {
        if (zs.unlocked) switchTab('zone',z.id);
        else if (core.unlockZone(z.id)) showToast('✨ '+core.zoneName(z.id));
        else showToast(core.fmt(z.unlockCost)+' 💰');
      };
      const worker = plot.querySelector('.artisan');
      if (worker) worker.onclick = () => {
        if (!core.tapZone(z.id).ok) return showToast(i18n.t('waiting'));
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
          worker.animate?.([{translate:'0 0'},{translate:'0 -14px'},{translate:'0 0'}],320);
      };
      town.appendChild(plot);
    });
    vp.appendChild(town);
    const layout = () => {
      const lanes = Math.min(island ? 3 : 5, Math.max(1,Math.floor(town.clientWidth / (island ? 460 : 365))));
      if (+town.dataset.lanes === lanes) return;
      town.querySelectorAll('.porter').forEach(el=>el.remove());
      const rows = Math.ceil(list.length/(2*lanes));
      const height = lanes===1 ? h : (rows-1)*177+264;
      town.dataset.lanes = lanes;
      town.dataset.height = height;
      town.style.setProperty('--lanes', lanes);
      town.style.aspectRatio = (440*lanes)+' / '+height;
      town.style.backgroundSize = (100/lanes)+'% '+(100*h/height)+'%';
      town.querySelectorAll('.plot').forEach((el,i)=>{
        const [x,y]=streetPoint(i,island,lanes);
        el.style.left = x/(4.4*lanes)+'%';
        el.style.top = (y-120)*100/height+'%';
      });
    };
    layout();
    villageObserver?.disconnect();
    if(window.ResizeObserver){
      villageObserver = new ResizeObserver(layout);
      villageObserver.observe(town);
    }
  }

  function renderMap(vp) {
    vp.innerHTML = "";
    const s = core.state;


    const hasSeasonalBakery = typeof core.getSeasonalBakeryState === "function" && Boolean(core.getSeasonalBakeryState());
    const wgUnlocked = typeof core.isBranchUnlocked === "function" && core.isBranchUnlocked("winter_greenhouse");
    if (s.activeMapRegion === "winter_yard" && !hasSeasonalBakery) s.activeMapRegion = "farm";
    if (s.activeMapRegion === "winter_greenhouse" && !wgUnlocked) s.activeMapRegion = "farm";

    const isIsland = s.activeMapRegion === "island";
    const isWinterYard = s.activeMapRegion === "winter_yard";
    const isGreenhouse = s.activeMapRegion === "winter_greenhouse";
    const list = data.ZONES.filter(z => z.region === s.activeMapRegion);

    if (!isWinterYard && !isGreenhouse) {
      const unlocked = list.filter(z => s.zones[z.id].unlocked).length;
      const progressLabel = escapeHtml(i18n.t("map_open_zones"));
      const animate = !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const hero = document.createElement("div");
      hero.className = "hero-banner village-hero" + (isIsland ? " island-mode" : "");
      const skin = !isIsland && s.theme !== 'classic';
      if (skin) hero.style.backgroundImage = 'url(assets/village/' + s.theme + '_wheat_scene.webp)';
      hero.innerHTML = `
        ${animate && !skin ? `<video class="hero-video-bg" src="assets/${isIsland ? "banquet_island_loop.mp4" : "wheat_field_loop.mp4"}" aria-hidden="true" autoplay loop muted playsinline></video>` : ""}
        <div class="hero-banner-text">
          <div class="hero-banner-title">${isIsland ? i18n.t("region_island") : skin ? i18n.t("moon_" + s.theme) : i18n.t("app_title")}</div>
          <div class="hero-banner-sub">${isIsland ? i18n.t("island_sub") : i18n.t("app_sub")}</div>
          <div class="map-progress">
            <label for="map-region-progress">${progressLabel} <strong>${unlocked}/${list.length}</strong></label>
            <progress id="map-region-progress" value="${unlocked}" max="${list.length}"></progress>
          </div>
        </div>
        ${isIsland ? "" : `<div class="cat-video-pip" aria-hidden="true">${s.pet !== "cat" ? `<img src="assets/fresh/${s.pet}.webp" alt="">` : animate ? `<video src="assets/cat_farmer_loop.mp4" poster="assets/cat_farmer.png" autoplay loop muted playsinline></video>` : `<img src="assets/cat_farmer.png" alt="">`}</div>`}
      `;
      vp.appendChild(hero);
    }

    const clubBtn=document.createElement('button');
    clubBtn.className='club-link';
    clubBtn.innerHTML='<img src="assets/village/postman_work.svg" alt="">'+i18n.t('channel_btn')+' · '+i18n.t('ref_section')+' ›';
    clubBtn.onclick=openSettings;
    vp.appendChild(clubBtn);
    const rBar = document.createElement("div");
    rBar.className = "region-bar wb-region-bar";
    rBar.innerHTML = `
      <button class="region-btn ${s.activeMapRegion === "farm" ? "active" : ""}" data-reg="farm">${escapeHtml(i18n.t("region_farm"))}</button>
      <button class="region-btn island ${isIsland ? "active" : ""}" data-reg="island">${escapeHtml(i18n.t("region_island"))}</button>
      ${hasSeasonalBakery ? `<button class="region-btn ${isWinterYard ? "active" : ""}" data-reg="winter_yard">${escapeHtml(i18n.t("region_winter_yard"))}</button>` : ""}
      <button class="region-btn ${isGreenhouse ? "active" : ""}" data-reg="winter_greenhouse">${wgUnlocked ? "" : LOCK_HTML} ${escapeHtml(i18n.t("region_winter_greenhouse"))}</button>
    `;
    rBar.querySelectorAll('[data-reg]').forEach(button => {
      const img = document.createElement('img');
      img.alt = '';
      img.src = 'assets/cottage/' + button.dataset.reg + '.svg';
      button.prepend(img);
    });
    rBar.querySelectorAll("button").forEach(b => {
      b.onclick = () => {
        const reg = b.dataset.reg;
        if (reg === "winter_greenhouse" && !core.isBranchUnlocked(reg)) {
          showToast(i18n.t("wg_locked_toast"));
          return;
        }
        s.activeMapRegion = reg;
        core.saveGame();
        renderViewport();
      };
    });
    vp.appendChild(rBar);

    if (isWinterYard) {
      const wrap = document.createElement("div");
      wrap.className = "wb-location-view";
      mountIceMail(wrap);
      vp.appendChild(wrap);
      return;
    }

    if (isGreenhouse) {
      const wrap = document.createElement("div");
      wrap.className = "wb-location-view";
      wrap.innerHTML = `
        <div class="seasonal-event-hero" style="display:flex; align-items:center; gap:10px;">
          <img src="assets/event/gingerbread_house.png" alt="" style="width:52px; height:52px; object-fit:contain; flex-shrink:0;" />
          <div>
            <div style="font-size:15px; font-weight:900;">${escapeHtml(i18n.t("region_winter_greenhouse"))} · <span class="badge">✓ ${escapeHtml(i18n.t("wb_branch_open"))}</span></div>
            <div style="font-size:12px; margin-top:3px;">${escapeHtml(i18n.t("wg_sub"))}</div>
          </div>
        </div>
        <p>◆ ${s.crystals} · ${escapeHtml(i18n.t('moon_farm').replace('72',core.crystalPeriod/3600000))} <strong id="moon-timer"></strong></p>
        ${s.stages.map((level,i)=>{
          const price = (level+1)*2;
          return `<section class="phase">
            <img src="assets/fresh/${['dew','grow','gem'][i]}.webp" alt="">
            <div><b>${i+1}. ${i18n.t('fresh_'+['dew','grow','cut'][i])}</b>
            <small>${level}/3 · ${24-level*2} ${i18n.t('fresh_hr')}</small>
            <progress max="1" value="${core.phases()[i]}"></progress></div>
            <button class="btn btn-sm btn-amber" data-phase="${i}" ${level===3 || price>s.crystals?'disabled':''}>${level===3?'✓':'−2 '+i18n.t('fresh_hr')+' · '+price+' ◆'}</button>
          </section>`;
        }).join('')}
        <button type="button" class="btn btn-amber btn-sm" id="wg-back-farm">${escapeHtml(i18n.t("wb_back_farm"))}</button>
      `;
      vp.appendChild(wrap);
      wrap.querySelectorAll('[data-phase]').forEach(btn => btn.onclick = () => {
        if (core.improveStage(Number(btn.dataset.phase))) { renderViewport(); updateHeader(); }
      });
      const back = $("wg-back-farm");
      if (back) back.onclick = () => { s.activeMapRegion = "farm"; core.saveGame(); renderViewport(); };
      return;
    }

    renderVillage(vp,list,isIsland);
  }

  function renderZone(vp, zoneId) {
    const z = data.getZone(zoneId);
    const zs = core.state.zones[zoneId];
    const calc = core.calcUpgradeCost(z, 1);
    const ms = core.getMilestoneInfo(zs.level);

    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="zone-view-head">
        <button class="btn btn-sm" id="z-back">${i18n.t("back")}</button>
        <strong>${product(z)} ${escapeHtml(core.zoneName(z.id))}</strong>
        <span class="badge">${i18n.t("lvl")} ${zs.level} / ${ms.maxed ? "MAX" : ms.next}</span>
      </div>
      <div class="scene-stage" id="z-stage">${(themed(z) || z.region === "farm" && z.id !== "wheat" && !FARM_ART_ZONES.has(z.id)) ? `<div class="art-stage-contain" style="background-image:url(${'assets/village/'+core.state.theme+'_'+z.id+'_scene.webp'})"><span class="art-stage-badge">${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><img class="friend" src="${coatImage(core.state.coat)}" alt=""></div></div>` : z.id === "wheat"
        ? `<div class="art-stage-contain" style="background-image:url('assets/wheat_field_bg.webp')"><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : FARM_ART_ZONES.has(z.id)
        ? `<div class="art-stage-framed"><div class="art-stage-blur" style="background-image:url('assets/zone_${z.id}.webp')"></div><img class="art-stage-fg" src="assets/zone_${z.id}.webp" alt="" /><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : ISLAND_ART_ZONES.has(z.id)
        ? `<div class="art-stage-contain" style="background-image:url('assets/zone_${z.id}.webp')"><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : svg.zoneScene(z, i18n.t("svg_raw_wait"))}</div>
      <div class="zone-panel">
        <div class="row-between">
          <span>⏱ ${core.getZoneCycleTime(z).toFixed(1)}s</span>
          <span class="badge">${escapeHtml(i18n.t("auto_sell"))}</span>
        </div>
        <div class="pbar" style="height:13px; margin-top:8px;">
          <div class="pbar-fill" id="z-pbar"></div>
        </div>
        <div class="row-between" style="margin-top:10px;">
          <span style="font-size:12px; font-weight:800;">${BOX_HTML} ${i18n.t("stock")}: <span id="z-stock">${core.state.stock[z.id] || 0}</span></span>
          <button class="btn btn-green" id="z-upg">${i18n.t("buy_lvl")} · ${core.fmt(calc.cost)} ${COIN_HTML}</button>
        </div>
        <div id="z-reqs">${renderReqChipsHtml(z)}</div>
        <div style="font-size:11px; color:var(--muted); margin-top:6px;">${i18n.t("tap_boost")}</div>
        <div id="z-shortage"></div>
      </div>
    `;
    vp.appendChild(wrap);

    sceneCache = {
      id: zoneId,
      cat: document.getElementById(`sc-${zoneId}-cat`),
      prod: document.getElementById(`sc-${zoneId}-prod`),
      spark: document.getElementById(`sc-${zoneId}-spark`),
      wait: document.getElementById(`sc-${zoneId}-wait`),
      pbar: document.getElementById("z-pbar"),
      stock: document.getElementById("z-stock"),
      shortage: document.getElementById("z-shortage"),
      artcat: document.getElementById("sc-worker-cat")
    };

    wrap.querySelector("#z-back").onclick = () => switchTab("map");
    wrap.querySelector("#z-reqs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-req-goto]");
      if (btn) switchTab("zone", btn.dataset.reqGoto);
    });
    wrap.querySelector("#z-upg").onclick = () => {
      if (core.buyUpgrade(z.id, 1)) renderViewport();
    };
    wrap.querySelector("#z-stage").onclick = () => {
      const res = core.tapZone(z.id);
      if (!res.ok && res.reason === "waiting") {
        const st = wrap.querySelector("#z-stage");
        st.classList.remove("shake");
        void st.offsetWidth;
        st.classList.add("shake");
        showToast(i18n.t("waiting"));
      }
    };
  }

  function updateZoneSceneLive() {
    if (!sceneCache || !activeZoneId) return;
    const z = data.getZone(activeZoneId);
    const zs = core.state.zones[activeZoneId];
    const p = zs.progress;
    const waiting = zs.progress === 0 && !zs.isWorking && !core.hasReq(core.recipeFor(z));

    if (sceneCache.pbar) {
      sceneCache.pbar.style.width = `${Math.round(p * 100)}%`;
      sceneCache.pbar.classList.toggle("waiting", waiting);
    }
    if (sceneCache.stock) sceneCache.stock.textContent = core.state.stock[activeZoneId] || 0;

    // Reset transient objects every frame so rapid +35% tap never freezes elements
    if (sceneCache.prod) sceneCache.prod.setAttribute("opacity", "0");
    if (sceneCache.spark) sceneCache.spark.setAttribute("opacity", "0");
    if (sceneCache.wait) sceneCache.wait.setAttribute("opacity", waiting ? "1" : "0");

    if (sceneCache.cat) {
      const bob = waiting ? 0 : Math.abs(Math.sin(p * Math.PI * 4)) * 7;
      sceneCache.cat.setAttribute("transform", `translate(118, ${(92 - bob).toFixed(1)})`);
    }
    if (sceneCache.artcat) {
      sceneCache.artcat.classList.toggle("working", !waiting && (zs.isWorking || p > 0));
    }
    if (!waiting && p >= 0.72) {
      const k = (p - 0.72) / 0.28;
      if (sceneCache.prod) {
        sceneCache.prod.setAttribute("opacity", "1");
        const px = 162 + k * 165;
        const py = 152 - Math.sin(k * Math.PI) * 76;
        sceneCache.prod.setAttribute("transform", `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
      }
      if (sceneCache.spark && k > 0.55) {
        sceneCache.spark.setAttribute("opacity", String(Math.sin(((k - 0.55) / 0.45) * Math.PI)));
      }
    }

    const reqBox = document.getElementById("z-reqs");
    if (reqBox && Object.keys(core.recipeFor(z) || {}).length > 0) {
      const key = Object.entries(core.recipeFor(z)).map(([k, v]) => `${k}:${core.state.stock[k] || 0}/${v}`).join(",");
      if (reqBox.dataset.key !== key) {
        reqBox.dataset.key = key;
        reqBox.innerHTML = renderReqChipsHtml(z);
      }
    }
    if (sceneCache.shortage) {
      const waitFlag = waiting ? "1" : "0";
      if (sceneCache.shortage.dataset.waiting !== waitFlag) {
        sceneCache.shortage.dataset.waiting = waitFlag;
        sceneCache.shortage.innerHTML = waiting
          ? `<div class="shortage-box"><strong>${i18n.t("need_ing")}</strong></div>`
          : "";
      }
    }
  }

  function renderUpgrades(vp) {
    const bar = document.createElement("div");
    bar.className = "mult-bar";
    for (const m of [1, 5, 10, "MAX"]) {
      const b = document.createElement("button");
      b.className = "mult-btn" + (buyMult === m ? " active" : "");
      b.textContent = m === "MAX" ? "MAX" : `×${m}`;
      b.onclick = () => { buyMult = m; renderViewport(); };
      bar.appendChild(b);
    }
    vp.appendChild(bar);

    for (const z of data.ZONES) {
      const zs = core.state.zones[z.id];
      if (!zs.unlocked) continue;
      const calc = core.calcUpgradeCost(z, buyMult);
      const ms = core.getMilestoneInfo(zs.level);
      const card = document.createElement("div");
      card.className = "list-card list-card--status upgrade-card";
      card.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${product(z)} ${escapeHtml(core.zoneName(z.id))} · ${i18n.t("lvl")} ${zs.level} ${ms.stars ? STAR_HTML + ms.stars : ""}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(core.getZoneUnitPrice(z))} · ⏱ ${core.getZoneCycleTime(z).toFixed(1)}s</div>
        </div>
        <button class="btn btn-green btn-sm" ${calc.count === 0 || core.state.coins < calc.cost ? "disabled" : ""}>
          ${calc.count === 0 ? "—" : `+${calc.count} · ${core.fmt(calc.cost)} ${COIN_HTML}`}
        </button>
      `;
      card.querySelector("button").onclick = () => {
        if (core.buyUpgrade(z.id, buyMult)) renderViewport();
      };
      vp.appendChild(card);
    }
  }

  function renderMarket(vp) {
    const statsBtn = document.createElement("button");
    statsBtn.className = "btn btn-teal market-stats-btn";
    statsBtn.innerHTML = `${CHART_HTML} ${i18n.t("stats_btn")}`;
    statsBtn.onclick = openStatsModal;
    vp.appendChild(statsBtn);
    const plat = sdk && typeof sdk.getPlatform === "function" ? sdk.getPlatform() : "web";
    if (plat === "telegram" || GM.isDebug) {
      const shopBtn = document.createElement("button");
      shopBtn.className = "btn btn-amber shop-open-btn";
      shopBtn.innerHTML = `${PAW_HTML} ${i18n.t("shop_btn")}`;
      shopBtn.onclick = openShopModal;
      vp.appendChild(shopBtn);
    }

    for (const z of data.ZONES) {
      const zs = core.state.zones[z.id];
      if (!zs.unlocked) continue;
      const st = core.state.stock[z.id] || 0;
      const res = core.getReserveFor(z.id);
      const card = document.createElement("div");
      card.className = "list-card market-card";
      card.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${product(z)} ${escapeHtml(core.zoneName(z.id))} <span class="badge">${BOX_HTML} ${st}</span> ${res > 0 ? `<span class="badge">${i18n.t("reserve")}: ${res}</span>` : ""}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(core.getZoneUnitPrice(z))} ${i18n.t("per_unit")}</div>
        </div>
        <div class="market-card-actions">
          <span class="badge">${escapeHtml(i18n.t("auto_sell"))}</span>
          <div class="market-card-buttons">
            <button class="btn btn-sm" data-s1="1" ${st < 1 ? "disabled" : ""}>-1</button>
            <button class="btn btn-amber btn-sm" data-sa="1" ${st < 1 ? "disabled" : ""}>${i18n.t("sell_all")}</button>
          </div>
        </div>
      `;
      card.querySelector("[data-s1]").onclick = () => { core.sellItem(z.id, 1); renderViewport(); };
      card.querySelector("[data-sa]").onclick = () => { core.sellItem(z.id, st); renderViewport(); };
      vp.appendChild(card);
    }
  }

  function renderOrders(vp) {
    const s = core.state;
    if (s.vipOrder && (!Number.isFinite(s.vipOrder.expiresAt) || s.vipOrder.expiresAt <= Date.now())) {
      s.vipOrder = null;
      core.ensureOrders();
      core.saveGame();
    }
    if (s.vipOrder) {
      const v = s.vipOrder;
      const z = data.getZone(v.zoneId);
      const ok = (s.stock[v.zoneId] || 0) >= v.qty;
      const vc = document.createElement("div");
      vc.className = "list-card list-card--status vip-order-card";
      vc.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title"><span class="badge badge-vip">${i18n.t("vip_order")}</span> ${product(z)} ${escapeHtml(core.zoneName(z.id))} ×${v.qty}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(v.pay)} ${v.paws ? ` + ${PAW_HTML}${v.paws}` : ""} · ${BOX_HTML} ${s.stock[v.zoneId] || 0}/${v.qty}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:4px;">
          <button class="btn btn-amber btn-sm" id="vip-done" ${ok ? "" : "disabled"}>${i18n.t("complete")}</button>
          <button class="btn btn-sm" id="vip-ad">${i18n.t(s.noAds ? "refresh_free" : "refresh_ad")}</button>
        </div>
      `;
      vc.querySelector("#vip-done").onclick = () => { core.completeOrder(null, true); renderViewport(); };
      vc.querySelector("#vip-ad").onclick = () => sdk.showRewarded(() => {
        s.vipOrder = null;
        core.ensureOrders();
        core.playSfx("buy");
        core.saveGame();
        renderViewport();
      }, null, (reason) => showAdError(reason), "vip_refresh");
      vp.appendChild(vc);
    }

    for (const o of s.orders) {
      const z = data.getZone(o.zoneId);
      const ok = (s.stock[o.zoneId] || 0) >= o.qty;
      const c = document.createElement("div");
      c.className = "list-card order-card";
      c.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${product(z)} ${escapeHtml(core.zoneName(z.id))} ×${o.qty}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(o.pay)} · ${BOX_HTML} ${s.stock[o.zoneId] || 0}/${o.qty}</div>
        </div>
        <button class="btn btn-green btn-sm" ${ok ? "" : "disabled"}>${i18n.t("complete")}</button>
      `;
      c.querySelector("button").onclick = () => { if (core.completeOrder(o.id)) renderViewport(); };
      vp.appendChild(c);
    }
  }

  function renderTech(vp) {
    const intro = document.createElement("div");
    intro.className = "tech-intro";
    intro.innerHTML = `<div class="tech-intro-icon">⚙️</div><div><strong>${escapeHtml(i18n.t("nav_tech"))}</strong><span>${escapeHtml(i18n.t("tech_intro_desc"))}</span></div>`;
    vp.appendChild(intro);
    for (const tDef of data.TECHS) {
      const cur = core.state.tech[tDef.id] || 0;
      const locked = core.state.totalEarned < tDef.gate;
      const maxed = cur >= tDef.max;
      const cost = Math.round(tDef.cost * Math.pow(tDef.mult, cur));
      const c = document.createElement("div");
      c.className = `list-card tech-card${locked ? " is-locked" : ""}${maxed ? " is-maxed" : ""}`;
      const progress = Math.min(100, Math.round((cur / tDef.max) * 100));
      c.innerHTML = `
        <div class="list-card-info">
          <div class="tech-card-head"><div class="list-card-title">${escapeHtml(locName(tDef))}</div><b class="tech-level">${cur}/${tDef.max}</b></div>
          <div class="tech-progress"><span style="width:${progress}%"></span></div>
          <div class="list-card-sub">${locked ? `${LOCK_HTML} ${core.fmt(tDef.gate)}` : (locDesc(tDef))}</div>
        </div>
        <button class="btn btn-teal btn-sm tech-buy" ${locked || maxed || core.state.coins < cost ? "disabled" : ""}>
          ${maxed ? "MAX" : `${core.fmt(cost)} ${COIN_HTML}`}
        </button>
      `;
      c.querySelector("button").onclick = () => { if (core.buyTech(tDef.id)) renderViewport(); };
      vp.appendChild(c);
    }
  }

  function renderFair(vp) {
    const s = core.state;
    const gain = core.getPendingPaws();
    const box = document.createElement("div");
    box.className = "zone-panel fair-prestige";
    box.innerHTML = `
      <h3>${FAIR_HTML} ${i18n.t("fair_title")}</h3>
      <p class="fair-prestige-desc">${i18n.t("fair_desc")}</p>
      <div class="fair-prestige-reward">
        <strong class="fair-prestige-balance">${PAW_HTML} ${s.goldenPaws}</strong>
        <button class="btn btn-amber" id="fair-reset" ${gain > 0 ? "" : "disabled"}>${i18n.t("fair_btn")} +${gain} ${PAW_HTML}</button>
      </div>
      ${gain === 0 ? `<p class="fair-prestige-need">${i18n.t("fair_need")} (${core.fmt(s.runEarned)}/150K)</p>` : ""}
      ${s.talents.paw_auto ? `<div class="row-between" style="margin-top:8px;"><span>${i18n.t("auto_mgr")}</span><button class="toggle-btn ${s.autoManagerEnabled ? "on" : ""}" id="fair-auto">${s.autoManagerEnabled ? i18n.t("on") : i18n.t("off")}</button></div>` : ""}
    `;
    vp.appendChild(box);

    box.querySelector("#fair-reset").onclick = () => {
      openModal(i18n.t("fair_title"), `
        <p style="font-size:13px;">${i18n.t("fair_confirm")}</p>
        <div class="row-between">
          <button class="btn" id="m-cancel">${i18n.t("cancel")}</button>
          <button class="btn btn-amber" id="m-ok">${i18n.t("yes_reset")}</button>
        </div>
      `);
      $("m-cancel").onclick = closeModal;
      $("m-ok").onclick = () => { closeModal(); core.doPrestige(); };
    };
    const autoBtn = box.querySelector("#fair-auto");
    if (autoBtn) autoBtn.onclick = () => { s.autoManagerEnabled = !s.autoManagerEnabled; core.saveGame(); renderViewport(); };

    if (typeof core.getDailyQuests === "function") {
      const dq = core.getDailyQuests();
      if (dq) {
        const qBox = document.createElement("div");
        qBox.className = "zone-panel fair-quests";
        const labelFor = (item) => {
          const tpl = item.id === "coins" ? i18n.t("dq_coins") : (item.id === "taps" ? i18n.t("dq_taps") : i18n.t("dq_orders"));
          return tpl.replace("{n}", core.fmt(item.target));
        };
        const rowsHtml = dq.items.map(it => {
          const pct = Math.min(100, Math.round((it.progress / Math.max(1, it.target)) * 100));
          const actionHtml = it.claimed
            ? `<span class="reward-badge-claimed" aria-label="${escapeHtml(i18n.t("dq_claimed"))}">✓ ${escapeHtml(i18n.t("dq_claimed"))}</span>`
            : `<button class="btn btn-green btn-sm" data-dq="${it.id}" ${it.done ? "" : "disabled"}>${escapeHtml(i18n.t("dq_claim"))} +${core.fmt(it.rewardCoins)}</button>`;
          return `<div class="list-card list-card--stacked fair-quest${it.claimed ? " reward-claimed" : (it.done ? " reward-active" : "")}">
            <div class="fair-quest-row">
              <strong>${escapeHtml(labelFor(it))}</strong>
              <span class="fair-quest-value">${core.fmt(Math.min(it.progress, it.target))}/${core.fmt(it.target)}</span>
            </div>
            <div class="pbar" role="progressbar" aria-label="${escapeHtml(labelFor(it))}" aria-valuenow="${pct}"><div class="pbar-fill" style="width:${pct}%"></div></div>
            <div class="fair-quest-row">
              <span class="fair-quest-value">${COIN_HTML} +${core.fmt(it.rewardCoins)}</span>
              ${actionHtml}
            </div>
          </div>`;
        }).join("");
        const bonusRewardText = dq.bonusPaws > 0 ? `+${dq.bonusPaws} ${PAW_HTML}` : `+${core.fmt(dq.bonusCoins)} ${COIN_HTML}`;
        const bonusBtnText = dq.allBonusClaimed ? i18n.t("dq_claimed") : `${i18n.t("dq_claim")} ${dq.bonusPaws > 0 ? "+" + dq.bonusPaws + " " + PAW_HTML : "+" + core.fmt(dq.bonusCoins)}`;
        qBox.innerHTML = `
          <h3>${ORDERS_HTML} ${i18n.t("dq_title")}</h3>
          <p class="fair-quest-streak">${i18n.t("dq_weekly_label").replace("{c}", String(dq.weeklyCompletedDays))}</p>
          <div class="fair-quest-list">${rowsHtml}</div>
          <div class="list-card list-card--status fair-quest-bonus${dq.allBonusClaimed ? " reward-claimed" : (dq.allClaimed ? " reward-active" : "")}">
            <div class="list-card-info">
              <div class="list-card-title" style="font-size:12px;">${dq.allBonusClaimed ? "✓ " : ""}${GIFT_HTML} ${escapeHtml(i18n.t("dq_bonus_label"))}</div>
              <div class="list-card-sub">${bonusRewardText}</div>
            </div>
            ${dq.allBonusClaimed
              ? `<span class="reward-badge-claimed" aria-label="${escapeHtml(i18n.t("dq_claimed"))}">✓ ${escapeHtml(i18n.t("dq_claimed"))}</span>`
              : `<button class="btn btn-amber btn-sm" data-dq="bonus" ${dq.allClaimed ? "" : "disabled"}>${bonusBtnText}</button>`}
          </div>
        `;
        qBox.querySelectorAll("[data-dq]").forEach(btn => {
          btn.onclick = () => {
            const res = core.claimDailyQuest(btn.dataset.dq);
            if (res && res.ok) {
              showToast(res.paws ? `+${res.paws} 🐾` : `+${core.fmt(res.coins)} 💰`);
              updateHeader();
              renderViewport();
            }
          };
        });
        vp.appendChild(qBox);
      }
    }

    for (const tDef of data.TALENTS) {
      const cur = s.talents[tDef.id] || 0;
      const maxed = cur >= tDef.max;
      const c = document.createElement("div");
      c.className = "list-card";
      c.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${escapeHtml(locName(tDef))} (${cur}/${tDef.max})</div>
          <div class="list-card-sub">${escapeHtml(locDesc(tDef))}</div>
        </div>
        <button class="btn btn-amber btn-sm" ${maxed || s.goldenPaws < tDef.cost ? "disabled" : ""}>${maxed ? "MAX" : tDef.cost + " 🐾"}</button>
      `;
      c.querySelector("button").onclick = () => { if (core.buyTalent(tDef.id)) renderViewport(); };
      vp.appendChild(c);
    }
  }

  let lastFocusedEl = null;

  function openModal(title, html, modalKind = null) {
    const root = $("modal-root");
    if (root.classList.contains("hidden")) {
      lastFocusedEl = document.activeElement;
    }
    activeModal = modalKind;
    root.classList.remove("hidden");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "modal-title");
    root.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <h3 id="modal-title">${escapeHtml(title)}</h3>
          <button class="btn btn-sm" id="modal-close" type="button" aria-label="${escapeHtml(i18n.t("modal_close"))}">✕</button>
        </div>
        <div id="modal-body">${html}</div>
      </div>
    `;
    const closeBtn = $("modal-close");
    if (closeBtn) {
      closeBtn.onclick = closeModal;
      try { closeBtn.focus(); } catch (_) {}
    }
  }

  function closeModal() {
    activeModal = null;
    const root = $("modal-root");
    root.classList.add("hidden");
    root.innerHTML = "";
    if (lastFocusedEl?.isConnected && typeof lastFocusedEl.focus === "function") {
      try { lastFocusedEl.focus({ preventScroll: true }); } catch (_) {}
    }
    lastFocusedEl = null;
  }

  function locEventField(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    const lang = i18n.getLang();
    return obj[lang] || obj.ru || obj.en || obj.tr || "";
  }

  let iceSession = null;
  function mountIceMail(container) {
    const { bakery } = core.getSeasonalBakeryState();
    const total = core.iceRouteCount;
    if (iceSession?.bakery !== bakery) iceSession = { bakery, index: Math.min(total - 1, bakery.deliveries || 0), moves: '' };
    const session = iceSession;
    const label = key => escapeHtml(i18n.t('ice_' + key));
    const art = { gift: 'ico_gift.png', star: 'ico_star.png', tree: 'event/pine.svg', cat: 'event/holiday-cat.svg', sled: 'event/sled.png' };
    const icon = key => '<img draggable="false" src="assets/' + art[key] + '" alt="' + label(key) + '">';
    const arrows = { L: '←', U: '↑', D: '↓', R: '→' };
    container.className = 'ice-mail';
    container.innerHTML = `<header><strong>${label('title')}</strong><button data-action="levels">${label('levels')}</button></header>
      <div class="ice-stats"></div><div class="ice-grid"></div><div class="ice-result" role="status"></div>
      <div class="ice-controls">${Object.entries(arrows).map(([dir, arrow]) => `<button data-slide="${dir}">${arrow}</button>`).join('')}</div>
      <div class="ice-tools"><button data-action="undo">${label('undo')}</button><button data-action="retry">${label('retry')}</button><button data-action="hint">${label('hint')} · <span data-hints></span></button></div>
      <details><summary>${label('how')}</summary><p>${label('goal')}</p></details>`;
    const grid = container.querySelector('.ice-grid');
    const result = container.querySelector('.ice-result');
    function draw(previous) {
      const { index, moves } = session;
      const { route, visited, position, delivered, star } = core.traceRoute(index, moves);
      const size = route.size || 5;
      const left = route.limit - moves.length;
      const collected = route.items.filter(n => visited.has(n)).length;
      const earned = (index < 30 ? bakery.medals : bakery.extraMedals) & (1 << (index % 30));
      grid.style.setProperty('--size', size);
      grid.innerHTML = Array.from({ length: size * size }, (_, n) => {
        let sprite = '';
        if (route.walls.includes(n)) {
          const variant = (index + route.walls.indexOf(n)) % 4;
          art.tree = 'event/pine' + (variant || '') + '.svg';
          sprite = icon('tree');
        }
        if (n === route.end) sprite = icon('cat');
        if (!visited.has(n) && route.items.includes(n)) sprite = icon('gift');
        if (!visited.has(n) && n === route.star) sprite = icon('star');
        const sled = position === n ? `<b class="ice-sled">${icon('sled')}</b>` : '';
        return `<span class="${visited.has(n) ? 'trail' : ''} ${n === route.end ? 'cat-stop' : ''}">${sprite}${sled}</span>`;
      }).join('');
      const sled = grid.querySelector('.ice-sled');
      if (previous != null && sled.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const from = grid.children[previous], to = grid.children[position];
        sled.animate([{transform: `translate(${from.offsetLeft-to.offsetLeft}px,${from.offsetTop-to.offsetTop}px)`}, {transform:'none'}], {duration:230, easing:'ease-out'});
      }
      container.querySelector('.ice-stats').innerHTML = `<strong>${index+1}/${total}</strong><span>${icon('gift')} ${collected}/${route.items.length}</span><span>${icon('star')} ${star || earned ? '✓' : '—'}</span><span>${label('moves')} ${left}</span>`;
      container.querySelectorAll('[data-slide]').forEach(btn => btn.disabled = !core.traceRoute(index, moves + btn.dataset.slide));
      container.querySelector('[data-action=undo]').disabled = !moves || delivered;
      container.querySelector('[data-action=hint]').disabled = delivered || !left;
      container.querySelector('[data-hints]').textContent = core.state.hints;
      result.textContent = !left && !delivered ? label('empty') : '';
      if (delivered) {
        const reward = session.reward ? ' +' + session.reward + ' ◆' : '';
        const message = index === 11 ? escapeHtml(i18n.t('region_winter_greenhouse')) : label(index === total - 1 ? 'final' : 'done');
        result.innerHTML = `<strong>${message}${reward}</strong><button data-action="${index < total - 1 ? 'next' : 'levels'}">${label(index < total - 1 ? 'next' : 'levels')}</button>`;
      }
    }
    function slide(dir) {
      if (!container.isConnected || !$('modal-root').classList.contains('hidden')) return;
      const next = core.traceRoute(session.index, session.moves + dir);
      if (!next) return;
      const previous = core.traceRoute(session.index, session.moves).position;
      session.moves += dir;
      if (next.delivered) {
        session.reward = core.finishRoute(session.index, session.moves)?.reward || 0;
        updateHeader();
        if (session.index === 11) renderViewport();
      }
      draw(previous);
    }
    session.slide = slide;
    function start(index) {
      Object.assign(session, { index, moves: '', reward: 0 });
      draw();
    }
    function levels() {
      const count = bakery.deliveries || 0;
      const buttons = Array.from({length: total}, (_, i) => `<button data-route="${i}" ${i > count ? 'disabled' : ''} class="${i === session.index ? 'current' : ''}">${i+1}${(i < 30 ? bakery.medals : bakery.extraMedals) & (1 << (i % 30)) ? icon('star') : i < count ? ' ✓' : ''}</button>`);
      openModal(label('levels'), `<div class="ice-picker">${buttons.join('')}</div><p>${label('goal')}</p>`);
      $('modal-body').querySelectorAll('[data-route]').forEach(btn => btn.onclick = () => {
        closeModal();
        start(Number(btn.dataset.route));
      });
    }
    container.onclick = e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.dataset.slide) return slide(btn.dataset.slide);
      switch (btn.dataset.action) {
        case 'levels': levels(); break;
        case 'next': start(session.index + 1); break;
        case 'retry': start(session.index); break;
        case 'undo': session.moves = session.moves.slice(0, -1); draw(); break;
        case 'hint': {
          if (!core.state.hints) {
            openHintShop(() => { if (container.isConnected) draw(); });
            return;
          }
          const hint = core.iceHint(session.index, session.moves);
          container.querySelector('[data-hints]').textContent = core.state.hints;
          result.textContent = hint ? label('hint') + ' ' + arrows[hint] : label('empty');
          btn.disabled = true;
          updateHeader();
          break;
        }
      }
    };
    let pointer;
    grid.onpointerdown = e => {
      if (!e.isPrimary) return;
      grid.setPointerCapture(e.pointerId);
      pointer = e;
    };
    grid.onpointercancel = () => pointer = null;
    grid.onpointerup = e => {
      if (!pointer || e.pointerId !== pointer.pointerId) return;
      const dx = e.clientX - pointer.clientX, dy = e.clientY - pointer.clientY;
      pointer = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return;
      slide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
    };
    draw();
  }

  function openSeasonalEventModal() {
    if (typeof core.getSeasonalEventState !== "function") return;
    const es = core.getSeasonalEventState();
    if (!es || !es.event) return;
    const ev = es.event;
    const evIcon = ev.icon || "🎄";
    const evTitle = locEventField(ev.title) || i18n.t("ev_seasonal_badge");
    const evDesc = locEventField(ev.desc);
    const incPct = Math.round((((ev.bonus && ev.bonus.incomeMult) || 1) - 1) * 100);
    const spdPct = Math.round((((ev.bonus && ev.bonus.speedMult) || 1) - 1) * 100);
    const bonusBadges = [];
    if (incPct > 0) bonusBadges.push(`<span class="badge">${escapeHtml(i18n.t("ev_bonus_income").replace("{pct}", String(incPct)))}</span>`);
    if (spdPct > 0) bonusBadges.push(`<span class="badge">${escapeHtml(i18n.t("ev_bonus_speed").replace("{pct}", String(spdPct)))}</span>`);
    if (es.isPreview) bonusBadges.push(`<span class="badge">${escapeHtml(i18n.t("ev_preview_badge"))}</span>`);

    const rows = es.items.map(it => {
      const pct = Math.max(0, Math.min(100, Math.round((it.progress / Math.max(1, it.target)) * 100)));
      const goalLabel = escapeHtml(locEventField(it.label));
      const cls = it.claimed ? " reward-claimed" : (it.done ? " reward-active" : "");
      const rewards = [];
      if (it.rewardCoins > 0) rewards.push(`<span class="seasonal-reward-pill">🪙 +${escapeHtml(core.fmt(it.rewardCoins))}</span>`);
      if (it.boostIncomeSec > 0) rewards.push(`<span class="seasonal-reward-pill">${escapeHtml(i18n.t("ev_boost_income").replace("{time}", fmtTimer(it.boostIncomeSec)))}</span>`);
      const action = it.claimed
        ? `<span class="reward-badge-claimed" aria-label="${escapeHtml(i18n.t("ev_claimed"))}">✓ ${escapeHtml(i18n.t("ev_claimed"))}</span>`
        : it.done ? `<button class="btn btn-green btn-sm" type="button" data-sev-claim="${escapeHtml(it.id)}">${escapeHtml(i18n.t("ev_claim"))}</button>` : "";
      return `<article class="sev-goal${cls}">
        <div class="sev-goal-heading">
          <h4>${goalLabel}</h4>
          <span>${escapeHtml(core.fmt(Math.min(it.progress, it.target)))}/${escapeHtml(core.fmt(it.target))}</span>
        </div>
        <progress value="${pct}" max="100" aria-label="${goalLabel}"></progress>
        <div class="sev-goal-reward"><div class="sev-reward-list">${rewards.join("")}</div>${action}</div>
      </article>`;
    }).join("");

    const acb = es.allCompleteBonus || { paws: 0, boostIncomeSec: 0 };
    const acbRewards = [];
    if (acb.paws > 0) acbRewards.push(`<span class="seasonal-reward-pill">🐾 +${escapeHtml(String(acb.paws))}</span>`);
    if (acb.boostIncomeSec > 0) acbRewards.push(`<span class="seasonal-reward-pill">${escapeHtml(i18n.t("ev_boost_income").replace("{time}", fmtTimer(acb.boostIncomeSec)))}</span>`);
    const bonusCls = es.allBonusClaimed ? " reward-claimed" : (es.allClaimed ? " reward-active" : "");
    const bonusAction = es.allBonusClaimed
      ? `<span class="reward-badge-claimed" aria-label="${escapeHtml(i18n.t("ev_claimed"))}">✓ ${escapeHtml(i18n.t("ev_claimed"))}</span>`
      : `<button class="btn btn-amber btn-sm" type="button" data-sev-claim="bonus" ${es.allClaimed ? "" : "disabled"}>${escapeHtml(i18n.t("ev_claim"))}</button>`;

    const completed = es.items.filter(it => it.done || it.claimed).length;
    const goalsLabel = escapeHtml(i18n.t("wb_events_tab"));
    const perm = ev.permanentUnlock;
    const branchBanner = perm ? `<div class="wb-branch-card${es.permanentUnlocked ? "" : " wb-branch-card-locked"}">
      <span>${escapeHtml(perm.icon || "🏡")} ${escapeHtml(locEventField(perm.title))}</span>
      <span>${escapeHtml(es.permanentUnlocked ? "✓ " + i18n.t("wb_branch_open") : i18n.t("wb_branch_locked"))}</span>
    </div>` : "";

    const yardBtn = ev.winterBakery
      ? `<button type="button" class="btn btn-sm sev-yard-link" id="sev-open-bakery">${escapeHtml(i18n.t("ev_open_bakery"))} <span aria-hidden="true">↗</span></button>`
      : "";

    const html = `
      <div class="sev-board">
        <div class="sev-banner">
          <div class="sev-dates">${escapeHtml(ev.startDate)} — ${escapeHtml(ev.endDate)}</div>
          <p>${escapeHtml(evDesc)}</p>
          <div class="seasonal-event-meta">${bonusBadges.join("")}</div>
          ${yardBtn}
        </div>
        <section class="sev-goals" aria-label="${goalsLabel}">
          <div class="sev-goal-heading sev-goals-heading"><h4>${goalsLabel}</h4><strong>${completed}/${es.items.length}</strong></div>
          <progress value="${completed}" max="${Math.max(es.items.length, 1)}" aria-label="${goalsLabel}"></progress>
          ${rows}
        </section>
        <article class="sev-goal sev-bonus${bonusCls}">
          <h4>${escapeHtml(i18n.t("ev_bonus_all"))}</h4>
          <div class="sev-goal-reward"><div class="sev-reward-list">${acbRewards.join("")}</div>${bonusAction}</div>
        </article>
        ${branchBanner}
      </div>
    `;
    openModal(`${evIcon} ${evTitle}`, html);
    const body = $("modal-body");
    if (body) {
      const openBakery = $("sev-open-bakery");
      if (openBakery) openBakery.onclick = () => { closeModal(); $("winter-yard-chip").click(); };
      body.querySelectorAll("[data-sev-claim]").forEach(btn => {
        btn.onclick = () => {
          const gid = btn.getAttribute("data-sev-claim");
          const res = core.claimSeasonalEventGoal(ev.id, gid);
          if (res && res.ok) {
            if (res.paws) showToast(`🐾 +${res.paws}`);
            else if (res.coins) showToast(`+${core.fmt(res.coins)}`);
            updateHeader();
            openSeasonalEventModal();
          }
        };
      });
    }
  }

  function openResetEventModal() {
    openModal(i18n.t("ev_reset_title"), `
      <div style="font-size:13px; line-height:1.4; margin-bottom:10px;">${escapeHtml(i18n.t("ev_reset_body"))}</div>
      <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; margin-bottom:12px; cursor:pointer;">
        <input type="checkbox" id="reset-ev-branch" checked />
        <span>${escapeHtml(i18n.t("ev_reset_branch_chk"))}</span>
      </label>
      <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
        <button class="btn btn-sm" id="reset-ev-cancel" type="button">${escapeHtml(i18n.t("ev_reset_cancel"))}</button>
        <button class="btn btn-amber btn-sm" id="reset-ev-confirm" type="button">${escapeHtml(i18n.t("ev_reset_confirm"))}</button>
      </div>
    `);
    if ($("reset-ev-cancel")) $("reset-ev-cancel").onclick = () => closeModal();
    if ($("reset-ev-confirm")) $("reset-ev-confirm").onclick = () => {
      const chk = $("reset-ev-branch");
      const resetBranchUnlock = chk ? Boolean(chk.checked) : true;
      if (typeof core.resetEventState === "function") {
        core.resetEventState("newyear_2027", { resetBranchUnlock });
      }
      closeModal();
      showToast(i18n.t("ev_reset_done"));
      updateHeader();
      renderViewport();
    };
  }

  function openCalendar() {
    const s = core.state;
    const can = core.canClaimCalendar();
    const curDay = (s.loginStreak % 7) + 1;
    const claimedUpTo = can ? (curDay - 1) : ((s.loginStreak % 7) || 7);
    const rows = data.LOGIN_REWARDS.map(r => {
      const label = [r.coins ? `${r.coins} ${COIN_HTML}` : "", r.paws ? `${r.paws} ${PAW_HTML}` : "", r.boost ? `×2 ${fmtTimer(r.boost)}` : ""].filter(Boolean).join(" + ");
      const isClaimed = r.day <= claimedUpTo;
      const isActive = can && r.day === curDay;
      const cls = isClaimed ? " reward-claimed" : (isActive ? " reward-active" : " reward-future");
      const right = isClaimed
        ? `<span class="cal-reward"><span class="cal-reward-label">${label}</span><span class="reward-badge-claimed">✓</span></span>`
        : `<span class="cal-reward"><span class="cal-reward-label">${label}</span></span>`;
      return `<div class="list-card cal-row${cls}">
        <strong class="cal-day">${isClaimed ? "✓ " : ""}${escapeHtml(i18n.t("day_label"))} ${r.day}</strong>${right}
      </div>`;
    }).join("");
    openModal(i18n.t("calendar_title"), rows + (can ? `
      <div class="row-between" style="margin-top:8px;">
        <button class="btn btn-green" id="cal-claim">${i18n.t("claim")}</button>
        <button class="btn btn-amber" id="cal-2x">${i18n.t(s.noAds ? "double_free" : "double_ad")}</button>
      </div>` : `<div style="text-align:center; font-weight:800; color:var(--green-dark);">${i18n.t("claimed")}</div>`));
    if (can) {
      $("cal-claim").onclick = () => { core.claimCalendar(false); closeModal(); updateHeader(); };
      $("cal-2x").onclick = () => sdk.showRewarded(() => { core.claimCalendar(true); closeModal(); updateHeader(); }, null, (reason) => showAdError(reason), "calendar_double");
    }
  }

  function openLab() {
    const s = core.state;
    const now = Date.now();
    let html = s.labSlots.map((sl, idx) => {
      if (!sl) {
        return `<div class="list-card lab-card"><div class="list-card-info"><div class="list-card-title">${i18n.t("lab_slot")} ${idx + 1}</div>
          <div class="lab-options">
            ${data.LAB_OPTIONS.map(o => {
              const cost = typeof core.getLabCost === "function" ? core.getLabCost(o) : (o.cost || 500);
              return `<button class="btn btn-sm" data-lab="${idx}:${o.id}" ${s.coins < cost ? "disabled" : ""}>${escapeHtml(locName(o))} · ${core.fmt(cost)} ${COIN_HTML}</button>`;
            }).join("")}
          </div></div></div>`;
      }
      const left = Math.max(0, Math.ceil((sl.endsAt - now) / 1000));
      const opt = data.LAB_OPTIONS.find(x => x.id === sl.optId);
      return `<div class="list-card">
        <div class="list-card-info">
          <div class="list-card-title">${escapeHtml(locName(opt))}</div>
          <div class="list-card-sub">${left === 0 ? i18n.t("lab_ready") : fmtTimer(left)}</div>
        </div>
        ${left === 0
          ? `<button class="btn btn-green btn-sm" data-labclaim="${idx}">${i18n.t("claim")}</button>`
          : `<button class="btn btn-amber btn-sm" data-labspeed="${idx}">${i18n.t(s.noAds ? "speedup_free" : "lab_speedup")}</button>`}
      </div>`;
    }).join("");
    openModal(i18n.t("lab_title"), html);

    $("modal-body").querySelectorAll("[data-lab]").forEach(b => {
      b.onclick = () => {
        const [i, oid] = b.dataset.lab.split(":");
        const opt = data.LAB_OPTIONS.find(x => x.id === oid);
        const cost = typeof core.getLabCost === "function" ? core.getLabCost(opt) : (opt.cost || 500);
        if (s.coins < cost) return showToast(i18n.t("need_coins_short") + " 💰");
        s.coins -= cost;
        s.labSlots[Number(i)] = { optId: oid, endsAt: Date.now() + opt.sec * 1000 };
        core.saveGame();
        updateHeader();
        openLab();
      };
    });
    $("modal-body").querySelectorAll("[data-labclaim]").forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.labclaim);
        const opt = data.LAB_OPTIONS.find(x => x.id === s.labSlots[idx].optId);
        if (opt.type === "income") s.labIncomeBonus += opt.reward;
        else if (opt.type === "speed") s.labSpeedBonus += opt.reward;
        else { s.goldenPaws += opt.reward; s.totalGoldenPaws += opt.reward; }
        s.labSlots[idx] = null;
        core.playSfx("milestone");
        core.saveGame();
        openLab();
      };
    });
    $("modal-body").querySelectorAll("[data-labspeed]").forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.labspeed);
        sdk.showRewarded(() => {
          s.labSlots[idx].endsAt -= 1800 * 1000;
          core.saveGame();
          openLab();
        }, null, (reason) => showAdError(reason), "lab_speedup");
      };
    });
  }

  function openCollection(sub = "helpers") {
    const s = core.state;
    let body = `<div class="tab-strip">
      <button class="btn btn-sm ${sub === "helpers" ? "btn-amber" : ""}" data-cs="helpers">${i18n.t("tab_helpers")}</button>
      <button class="btn btn-sm ${sub === "decor" ? "btn-amber" : ""}" data-cs="decor">${i18n.t("tab_decor")}</button>
      <button class="btn btn-sm ${sub === "ach" ? "btn-amber" : ""}" data-cs="ach">${i18n.t("tab_ach")}</button>
    </div>`;

    if (sub === "helpers") {
      const fallbackZone = activeZoneId && s.zones[activeZoneId] && s.zones[activeZoneId].unlocked ? activeZoneId : "wheat";
      const targetZone = helperTargetZone && s.zones[helperTargetZone] && s.zones[helperTargetZone].unlocked
        ? helperTargetZone
        : fallbackZone;
      helperTargetZone = targetZone;
      const unlockedZones = data.ZONES.filter(z => s.zones[z.id].unlocked);
      const recruitCost = typeof core.getHelperRecruitCost === "function" ? core.getHelperRecruitCost() : 1500;
      body += `<div class="row-between" style="margin-bottom:8px;">
        <button class="btn btn-green btn-sm" id="rec-coin" ${s.coins < recruitCost ? "disabled" : ""}>${i18n.t("recruit_coin")} (${core.fmt(recruitCost)} ${COIN_HTML})</button>
        <button class="btn btn-amber btn-sm" id="rec-ad">${i18n.t(s.noAds ? "recruit_free" : "recruit_ad")}</button>
      </div>`;
      body += `<div style="font-size:11px; font-weight:800; color:var(--muted); margin:0 0 4px;">${i18n.t("helper_target")}</div>
        <div class="tab-strip" style="flex-wrap:wrap; gap:4px;">${unlockedZones.map(z =>
          `<button class="btn btn-sm ${targetZone === z.id ? "btn-amber" : ""}" data-target="${z.id}">${product(z)} ${escapeHtml(core.zoneName(z.id))}</button>`
        ).join("")}</div>`;
      body += data.HELPERS.map(h => {
        const lv = s.ownedHelpers[h.id] || 0;
        return `<div class="list-card">
          <div class="list-card-info">
            <div class="list-card-title">${h.emoji} ${escapeHtml(locName(h))} (${i18n.t("helper_rarity." + h.rarity)}) ${lv ? i18n.t("lvl") + lv : ""}</div>
            <div class="list-card-sub">+${Math.round(h.val * 100)}% ${i18n.t("helper_bonus." + h.bonusType)}</div>
          </div>
          ${lv ? `<button class="btn btn-sm" data-assign="${h.id}">${s.assignedHelpers[targetZone] === h.id ? i18n.t("assigned") : i18n.t("assign")}</button>` : LOCK_HTML}
        </div>`;
      }).join("");
    } else if (sub === "decor") {
      const ownedDecorCount = Object.values(s.ownedDecor || {}).filter(Boolean).length;
      body += data.DECOR.map(d => {
        const own = !!s.ownedDecor[d.id];
        const price = Math.round(d.cost * Math.pow(1.45, ownedDecorCount));
        return `<div class="list-card">
          <div class="list-card-info">
            <div class="list-card-title">${d.emoji} ${escapeHtml(locName(d))}</div>
            <div class="list-card-sub">+${Math.round(d.bonus * 100)}% ${i18n.t("global_income")}</div>
          </div>
          <button class="btn btn-green btn-sm" data-decor="${d.id}" ${own || s.coins < price ? "disabled" : ""}>${own ? "✓" : `${core.fmt(price)} ${COIN_HTML}`}</button>
        </div>`;
      }).join("");
    } else {
      body += data.ACH_FAMILIES.map(f => {
        const tier = s.achievementTiers[f.id] || 0;
        const val = f.stat === "zonesUnlocked"
          ? data.ZONES.filter(z => s.zones[z.id].unlocked).length
          : (f.stat === "totalEarned" ? s.totalEarned : (s.stats[f.stat] || 0));
        const target = tier < 3 ? f.tiers[tier] : f.tiers[2];
        const can = tier < 3 && val >= target;
        return `<div class="list-card">
          <div class="list-card-info">
            <div class="list-card-title">${escapeHtml(locName(f))} (${tier}/3)</div>
            <div class="list-card-sub">${core.fmt(val)} / ${core.fmt(target)}</div>
          </div>
          <button class="btn btn-amber btn-sm" data-ach="${f.id}" ${can ? "" : "disabled"}>${tier >= 3 ? "MAX" : `${f.rewards[tier]} ${COIN_HTML}`}</button>
        </div>`;
      }).join("");
    }

    openModal(i18n.t("col_title"), body);
    $("modal-body").querySelectorAll("[data-cs]").forEach(b => b.onclick = () => openCollection(b.dataset.cs));
    if ($("rec-coin")) $("rec-coin").onclick = () => {
      const recruitCost = typeof core.getHelperRecruitCost === "function" ? core.getHelperRecruitCost() : 1500;
      if (s.coins < recruitCost) return showToast(i18n.t("need_coins_short") + " 💰");
      s.coins -= recruitCost;
      const pick = data.HELPERS[Math.floor(Math.random() * data.HELPERS.length)];
      s.ownedHelpers[pick.id] = (s.ownedHelpers[pick.id] || 0) + 1;
      showToast(`${pick.emoji} ${locName(pick)}!`);
      core.saveGame();
      updateHeader();
      openCollection("helpers");
    };
    if ($("rec-ad")) $("rec-ad").onclick = () => sdk.showRewarded(() => {
      const pick = data.HELPERS[Math.floor(Math.random() * data.HELPERS.length)];
      s.ownedHelpers[pick.id] = (s.ownedHelpers[pick.id] || 0) + 1;
      showToast(`${pick.emoji} ${locName(pick)}!`);
      core.saveGame();
      openCollection("helpers");
    }, null, (reason) => showAdError(reason), "helper_recruit");
    $("modal-body").querySelectorAll("[data-target]").forEach(b => b.onclick = () => {
      helperTargetZone = b.dataset.target;
      openCollection("helpers");
    });
    $("modal-body").querySelectorAll("[data-assign]").forEach(b => b.onclick = () => {
      const target = helperTargetZone || activeZoneId || "wheat";
      const hid = b.dataset.assign;
      if (!s.ownedHelpers[hid] || !s.zones[target] || !s.zones[target].unlocked) return;
      // A helper can be assigned to only one zone at a time.
      for (const zid of Object.keys(s.assignedHelpers)) {
        if (s.assignedHelpers[zid] === hid) delete s.assignedHelpers[zid];
      }
      s.assignedHelpers[target] = hid;
      helperTargetZone = target;
      core.saveGame();
      openCollection("helpers");
    });
    $("modal-body").querySelectorAll("[data-decor]").forEach(b => b.onclick = () => {
      const d = data.DECOR.find(x => x.id === b.dataset.decor);
      if (!d || s.ownedDecor[d.id]) return;
      const ownedDecorCount = Object.values(s.ownedDecor || {}).filter(Boolean).length;
      const price = Math.round(d.cost * Math.pow(1.45, ownedDecorCount));
      if (s.coins >= price) { s.coins -= price; s.ownedDecor[d.id] = true; core.saveGame(); openCollection("decor"); }
    });
    $("modal-body").querySelectorAll("[data-ach]").forEach(b => b.onclick = () => {
      const f = data.ACH_FAMILIES.find(x => x.id === b.dataset.ach);
      const t = s.achievementTiers[f.id] || 0;
      const val = f.stat === "zonesUnlocked" ? data.ZONES.filter(z => s.zones[z.id].unlocked).length : (f.stat === "totalEarned" ? s.totalEarned : (s.stats[f.stat] || 0));
      if (t < 3 && val >= f.tiers[t]) { s.coins += f.rewards[t]; s.achievementTiers[f.id] = t + 1; core.playSfx("milestone"); core.saveGame(); openCollection("ach"); }
    });
  }



  let hintAdPending = false;
  function openHintShop(redraw) {
    const s = core.state;
    openModal(i18n.t('moon_hint'), `<div class="moon-options">
      <strong>${escapeHtml(i18n.t('moon'))} · ◆ ${s.crystals}</strong>
      <button class="btn btn-green" id="hint-ad" ${hintAdPending ? 'disabled' : ''}>${escapeHtml(i18n.t(s.noAds ? 'moon_free' : 'moon_video'))}</button>
      <button class="btn btn-amber" id="hint-buy" ${s.crystals ? '' : 'disabled'}>${escapeHtml(i18n.t('moon_spend'))}</button>
      <button class="btn" id="hint-store">${escapeHtml(i18n.t('shop_title'))}</button>
    </div>`, 'hints');
    const refresh = () => {
      if (activeModal === 'hints') closeModal();
      updateHeader();
      redraw();
    };
    $('hint-store').onclick = openShopModal;
    $('hint-buy').onclick = () => { if (core.buyHints()) refresh(); };
    const ad = $('hint-ad');
    ad.onclick = () => {
      if (hintAdPending) return;
      hintAdPending = true;
      ad.disabled = true;
      let rewarded = false;
      sdk.showRewarded(() => {
        if (rewarded) return;
        rewarded = true;
        core.addHints();
        refresh();
      }, () => {
        hintAdPending = false;
        if ($('hint-ad')) $('hint-ad').disabled = false;
      }, showAdError, 'ice_hints');
    };
  }

  function mountThemes() {
    const s = core.state;
    const cards = Object.entries(core.themes).map(([id, price]) => {
      const owned = s.themes.includes(id);
      const active = s.theme === id;
      const action = active ? '✓' : owned ? i18n.t('moon_equip') : price + ' ◆';
      return `<button class="theme-option" data-skin="${id}" ${active || (!owned && s.crystals < price) ? 'disabled' : ''}>
        <span>${escapeHtml(i18n.t('moon_' + id))}</span><b>${escapeHtml(action)}</b></button>`;
    });
    const panel = document.createElement('section');
    panel.className = 'moon-options';
    panel.innerHTML = `<strong>${escapeHtml(i18n.t('moon'))} · ◆ ${s.crystals}</strong>
      <small>${escapeHtml(i18n.t('moon_desc'))}</small>
      <strong>${escapeHtml(i18n.t('moon_themes'))}</strong>${cards.join('')}<strong>${i18n.t('fresh_pets')}</strong>${Object.entries(core.pets).map(([id,price])=>{
        const owned = s.pets.includes(id);
        return `<button class="theme-option" data-pet="${id}" ${s.pet===id || (!owned && price>s.crystals)?'disabled':''}><span><img class="product" src="assets/fresh/${id}.webp" alt=""> ${i18n.t('fresh_'+id)}</span><b>${s.pet===id?'✓':owned?i18n.t('moon_equip'):price+' ◆'}</b></button>`;
      }).join('')}`;
    const wardrobe = document.createElement('section');
    wardrobe.className = 'moon-options';
    wardrobe.innerHTML = `<strong>${i18n.t('coat_title')}</strong>
      <div class="coat-fitting"><img alt=""><button type="button" class="btn btn-amber"></button></div>
      <div class="coat-rack">${Object.keys(core.coats).map(id=>`<button type="button" data-coat="${id}"><img src="${coatImage(id)}" alt="">${i18n.t('coat_'+id)}</button>`).join('')}</div>`;
    panel.querySelector('small').after(wardrobe);
    function preview(id) {
      const owned = s.coats.includes(id);
      wardrobe.querySelector('.coat-fitting img').src = coatImage(id);
      const action = wardrobe.querySelector('.coat-fitting button');
      action.textContent = s.coat===id ? '✓ '+i18n.t('coat_'+id) : owned ? i18n.t('moon_equip') : i18n.t('coat_buy')+' · '+core.coats[id]+' ◆';
      action.disabled = s.coat===id || (!owned && s.crystals<core.coats[id]);
      if(id==='postman'&&!owned){action.disabled=true;action.textContent=i18n.t('channel_btn');}
      action.onclick = () => {
        if (!core.selectCoat(id)) return;
        renderViewport(); updateHeader(); panel.remove(); mountThemes();
      };
      wardrobe.querySelectorAll('[data-coat]').forEach(btn=>{
        btn.setAttribute('aria-pressed',String(btn.dataset.coat===id));
        btn.onclick = () => preview(btn.dataset.coat);
      });
    }
    preview(s.coat);
    $('modal-body').prepend(panel);
    panel.querySelectorAll('[data-skin],[data-pet]').forEach(btn => btn.onclick = () => {
      if (!(btn.dataset.pet ? core.selectPet(btn.dataset.pet) : core.selectTheme(btn.dataset.skin))) return;
      renderViewport();
      updateHeader();
      panel.remove();
      mountThemes();
    });
  }

  async function openShopModal() {
    const s = core.state;
    const isTg = sdk && typeof sdk.isTelegram === "function" && sdk.isTelegram();
    const backendReady = sdk && typeof sdk.hasStarsBackend === "function" && sdk.hasStarsBackend();
    if (typeof core.markShopHighlightSeen === "function") core.markShopHighlightSeen();
    updateHeader();
    const orderMap = { starter_pack: 0, no_ads: 1, paws_10: 2, paws_50: 3 };
    const products = (await sdk.getCatalog()).slice().sort((a, b) => (orderMap[a.id] ?? 9) - (orderMap[b.id] ?? 9));

    if (isTg && !backendReady && !GM.isDebug) {
      const rows = products.map(p => `<div class="shop-card">
        <div class="shop-card-info">
          <div class="shop-card-title">${p.icon || "🐾"} ${escapeHtml(p.title)}${p.id === "paws_50" ? `<span class="shop-badge">${escapeHtml(i18n.t("shop_best_value"))}</span>` : ""}</div>
          <div class="shop-card-desc">${escapeHtml(p.desc || "")}</div>
        </div>
        <button class="btn btn-amber btn-sm" disabled>${p.price}</button>
      </div>`).join("");
      const notice = `<div style="font-size:12px; font-weight:800; color:var(--accent-dark); text-align:center; padding:8px; background:#fef3c7; border:2px solid #f59e0b; border-radius:12px; margin-bottom:8px;">★ ${i18n.t("shop_coming_soon")}</div>`;
      openModal(i18n.t("shop_title"), notice + rows, "shop");
      mountThemes();
      return;
    }

    if (!isTg && !GM.isDebug) {
      openModal(i18n.t("shop_title"), "", "shop");
      mountThemes();
      return;
    }

    const rows = products.map(p => {
      const owned = p.id === "no_ads" && s.noAds;
      return `<div class="shop-card">
        <div class="shop-card-info">
          <div class="shop-card-title">${p.icon || "🐾"} ${escapeHtml(p.title)}${p.id === "paws_50" ? `<span class="shop-badge">${escapeHtml(i18n.t("shop_best_value"))}</span>` : ""}</div>
          <div class="shop-card-desc">${escapeHtml(p.desc || "")}</div>
        </div>
        <button class="btn btn-amber btn-sm" data-buy="${p.id}" ${owned ? "disabled" : ""}>${owned ? "✓" : p.price}</button>
      </div>`;
    }).join("");

    const note = GM.isDebug
      ? `<div style="font-size:11px; color:var(--muted); text-align:center; margin-top:6px;">${i18n.t("shop_demo_note")}</div>`
      : "";
    const canSync = isTg && backendReady;
    const syncLine = canSync ? `<div id="shop-sync" style="font-size:11px; color:var(--muted); text-align:center; margin-top:6px;">${i18n.t("shop_syncing")}</div>` : "";

    openModal(i18n.t("shop_title"), rows + note + syncLine, "shop");
    mountThemes();

    if (canSync) {
      core.syncGrants().then(r => {
        const el = $("shop-sync");
        if (!el || activeModal !== "shop") return;
        if (r && r.applied > 0) { updateHeader(); openShopModal(); }
        else if (r && r.ok) el.textContent = i18n.t("shop_synced");
        else el.textContent = i18n.t("shop_unavailable");
      }).catch(() => {
        const el = $("shop-sync");
        if (el && activeModal === "shop") el.textContent = i18n.t("shop_unavailable");
      });
    }

    $("modal-body").querySelectorAll("[data-buy]").forEach(btn => {
      btn.onclick = async () => {
        const pid = btn.dataset.buy;
        btn.disabled = true;
        try {
          const res = await sdk.buyItem(pid);
          if (res && res.ok) {
            // Server-authoritative fulfillment: apply only grants recorded by the webhook.
            if (res.demo) {
              core.grantPurchase(pid);
              updateHeader();
              if (activeModal === "shop") openShopModal();
            } else {
              let applied = 0;
              if (Array.isArray(res.grants) && res.grants.length > 0) {
                applied = core.applyGrants(res.grants);
                if (typeof core.ackProcessedGrants === "function") {
                  // The core waits for a successful cloud save before acking the server.
                  core.ackProcessedGrants(res.grants).catch(() => {});
                }
              }
              if (res.pending || applied === 0) {
                showToast(i18n.t("shop_pending"));
              }
              updateHeader();
              if (activeModal === "shop") openShopModal();
            }
          } else {
            btn.disabled = false;
            const msg = res && res.reason === "coming_soon"
              ? i18n.t("shop_coming_soon")
              : (res && res.reason === "init_data_expired"
                ? i18n.t("shop_session_expired")
                : (res && res.reason === "unavailable" ? i18n.t("shop_unavailable") : i18n.t("shop_cancelled")));
            showToast(msg);
          }
        } catch (e) {
          btn.disabled = false;
          showToast(i18n.t("shop_cancelled"));
        }
      };
    });
  }

  function openStatsModal() {
    const st = core.getEconomyStats();
    const unlocked = data.ZONES.filter(z => core.state.zones[z.id].unlocked);
    const maxRate = Math.max(1, ...unlocked.map(z => Math.max(st.prodPerMin[z.id] || 0, st.consPerMin[z.id] || 0)));

    const rows = unlocked.map(z => {
      const p = st.prodPerMin[z.id] || 0;
      const c = st.consPerMin[z.id] || 0;
      const n = st.netPerMin[z.id] || 0;
      const nCls = n > 0.05 ? "net-pos" : (n < -0.05 ? "net-neg" : "net-zero");
      const nStr = (n > 0 ? "+" : "") + n.toFixed(1) + "/" + i18n.t("per_min");
      const pW = Math.round((p / maxRate) * 100);
      const cW = Math.round((c / maxRate) * 100);
      return `<div class="stats-row">
        <div class="stats-row-top">
          <span>${product(z)} ${escapeHtml(core.zoneName(z.id))}</span>
          <span class="${nCls}">${nStr}</span>
        </div>
        <div class="stats-row-meta">
          <span>${i18n.t("out_label")}: <b>${p.toFixed(1)}/${i18n.t("per_min")}</b></span>
          <span>${i18n.t("use_label")}: <b>${c.toFixed(1)}/${i18n.t("per_min")}</b></span>
          <span>${BOX_HTML} <b>${core.state.stock[z.id] || 0}</b></span>
        </div>
        <div class="stats-bar">
          <div class="stats-bar-prod" style="width:${Math.min(100, pW)}%"></div>
          <div class="stats-bar-cons" style="width:${Math.min(100, cW)}%"></div>
        </div>
      </div>`;
    }).join("");

    const kpi = `<div class="stats-summary-card">
      <div class="stats-kpi">
        <div class="stats-kpi-label">${i18n.t("income_sec")}</div>
        <div class="stats-kpi-val">${COIN_HTML} ${core.fmt(st.totalIncomePerSec)}</div>
      </div>
      <div class="stats-kpi">
        <div class="stats-kpi-label">${i18n.t("income_min")}</div>
        <div class="stats-kpi-val">${COIN_HTML} ${core.fmt(st.totalIncomePerMin)}</div>
      </div>
    </div>`;

    openModal(i18n.t("stats_title"), kpi + rows);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let lbLastOpenSubmitAt = 0;
  let lbRefreshCooldownUntil = 0;
  let lbRefreshCooldownTimer = null;
  let lbLoading = false;
  const LB_OPEN_SUBMIT_INTERVAL_MS = 10000;
  const LB_REFRESH_COOLDOWN_MS = 5000;

  function updateLeaderboardRefreshBtn() {
    const btn = $("lb-refresh-btn");
    if (!btn) return;
    const rem = Math.max(0, Math.ceil((lbRefreshCooldownUntil - Date.now()) / 1000));
    btn.disabled = lbLoading || rem > 0;
    const label = escapeHtml(i18n.t("lb_refresh"));
    btn.innerHTML = lbLoading
      ? `⏳ ${label}`
      : (rem > 0 ? `🔄 ${label} (${rem})` : `🔄 ${label}`);
  }

  function startLeaderboardCooldown() {
    lbRefreshCooldownUntil = Date.now() + LB_REFRESH_COOLDOWN_MS;
    if (lbRefreshCooldownTimer) {
      clearInterval(lbRefreshCooldownTimer);
      lbRefreshCooldownTimer = null;
    }
    updateLeaderboardRefreshBtn();
    lbRefreshCooldownTimer = setInterval(() => {
      if (activeModal !== "leaderboard" || Date.now() >= lbRefreshCooldownUntil) {
        clearInterval(lbRefreshCooldownTimer);
        lbRefreshCooldownTimer = null;
      }
      updateLeaderboardRefreshBtn();
    }, 500);
  }

  function loadLeaderboardData(opts = {}) {
    if (activeModal !== "leaderboard") return;
    const box = $("lb-content");
    if (!box) return;
    const s = core.state;
    const shouldForceSubmit = Boolean(opts && opts.forceSubmit);
    const shouldSubmitOnOpen = Boolean(opts && opts.submitOnOpen);
    lbLoading = true;
    box.innerHTML = `<div style="font-size:12px; color:var(--muted); padding:8px 0;">${i18n.t("lb_loading")}</div>`;
    updateLeaderboardRefreshBtn();

    let submitPromise = Promise.resolve();
    if (core && typeof core.maybeSubmitScore === "function" && s && s.totalGoldenPaws > 0) {
      if (shouldForceSubmit) {
        lbLastOpenSubmitAt = Date.now();
        submitPromise = Promise.resolve(core.maybeSubmitScore(true)).catch(() => {});
      } else if (shouldSubmitOnOpen && Date.now() - lbLastOpenSubmitAt >= LB_OPEN_SUBMIT_INTERVAL_MS) {
        lbLastOpenSubmitAt = Date.now();
        submitPromise = Promise.resolve(core.maybeSubmitScore(true)).catch(() => {});
      }
    }

    submitPromise.then(() => sdk.getLeaderboard()).then(res => {
      lbLoading = false;
      if (activeModal !== "leaderboard") return;
      const curBox = $("lb-content");
      if (!curBox) return;
      updateLeaderboardRefreshBtn();
      if (!res || !res.ok) {
        const msg = res && res.reason === "offline" ? i18n.t("lb_offline") : i18n.t("lb_unavailable");
        curBox.innerHTML = `<div class="state-empty leaderboard-status">${msg}</div>
          <div class="list-card"><strong>⭐ ${escapeHtml(i18n.t("lb_you"))}</strong><span>🐾 ${s.totalGoldenPaws}</span></div>
          <button class="btn btn-sm lb-refresh-btn" id="lb-retry" type="button" style="margin-top:8px;">${i18n.t("lb_retry")}</button>`;
        const retryBtn = $("lb-retry");
        if (retryBtn) retryBtn.onclick = () => {
          if (Date.now() < lbRefreshCooldownUntil || lbLoading) return;
          startLeaderboardCooldown();
          loadLeaderboardData({ forceSubmit: true });
        };
        return;
      }
      if (!res.entries || res.entries.length === 0) {
        curBox.innerHTML = `<div class="state-empty">${i18n.t("lb_empty")}</div>`;
        return;
      }
      curBox.innerHTML = res.entries.map(r => {
        const name = escapeHtml(r.nickname || "Player");
        const label = r.isMe ? `⭐ ${name} (${escapeHtml(i18n.t("lb_you"))})` : name;
        const cls = r.isMe ? ' style="border-color:var(--accent,#0f766e);"' : "";
        return `<div class="list-card"${cls}><strong>#${r.rank} ${label}</strong><span>🐾 ${r.score}</span></div>`;
      }).join("");
    }).catch(() => {
      lbLoading = false;
      if (activeModal !== "leaderboard") return;
      const curBox = $("lb-content");
      if (!curBox) return;
      updateLeaderboardRefreshBtn();
      curBox.innerHTML = `<div class="state-empty leaderboard-status">${i18n.t("lb_unavailable")}</div>
        <button class="btn btn-sm lb-refresh-btn" id="lb-retry" type="button">${i18n.t("lb_retry")}</button>`;
      const retryBtn = $("lb-retry");
      if (retryBtn) retryBtn.onclick = () => {
        if (Date.now() < lbRefreshCooldownUntil || lbLoading) return;
        startLeaderboardCooldown();
        loadLeaderboardData({ forceSubmit: true });
      };
    });
  }

  function openLeaderboard() {
    const s = core.state;
    const canServer = sdk && typeof sdk.getLeaderboard === "function" && (typeof sdk.hasLeaderboardBackend !== "function" || sdk.hasLeaderboardBackend());
    const refreshBtnHtml = canServer
      ? `<button class="btn btn-sm lb-refresh-btn" id="lb-refresh-btn" type="button">🔄 ${escapeHtml(i18n.t("lb_refresh"))}</button>`
      : "";
    const head = `<div class="modal-cat-corner lb-head">
      <div class="lb-head-left"><img src="assets/cat_farmer.png" alt="" /><span>${i18n.t("lb_top_cats")}</span></div>
      ${refreshBtnHtml}
    </div>`;

    if (!canServer) {
      openModal(i18n.t("lb_title"), `${head}
        <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${i18n.t("lb_offline")}</div>
        <div class="list-card"><strong>#1 ⭐ ${escapeHtml(i18n.t("lb_you"))}</strong><span>🐾 ${s.totalGoldenPaws}</span></div>
      `, "leaderboard");
      return;
    }

    openModal(i18n.t("lb_title"), `${head}
      <div id="lb-content" style="font-size:12px; color:var(--muted); padding:8px 0;">${i18n.t("lb_loading")}</div>
    `, "leaderboard");

    const refBtn = $("lb-refresh-btn");
    if (refBtn) {
      refBtn.onclick = () => {
        if (Date.now() < lbRefreshCooldownUntil || lbLoading) return;
        startLeaderboardCooldown();
        loadLeaderboardData({ forceSubmit: true });
      };
      updateLeaderboardRefreshBtn();
    }

    loadLeaderboardData({ submitOnOpen: true });
  }

  function openSettings() {
    const s = core.state;
    const refUrl = sdk && typeof sdk.getShareUrl === "function" ? sdk.getShareUrl() : "";
    const channelUrl = sdk && typeof sdk.getChannelUrl === "function" ? sdk.getChannelUrl() : "";
    const shareMsg = i18n.t("share_text").replace("{paws}", String(s.totalGoldenPaws || 0));
    openModal(i18n.t("settings_title"), `
      <div class="list-card settings-row"><strong>${i18n.t("lang")}</strong><div class="settings-actions">${["ru","en","tr"].map(l => `<button class="btn btn-sm ${i18n.getLang() === l ? "btn-amber" : ""}" data-set-lang="${l}" type="button" aria-pressed="${i18n.getLang() === l}">${l.toUpperCase()}</button>`).join("")}</div></div>
      <div class="list-card"><strong>${i18n.t("sound")}</strong><button class="btn btn-sm" id="set-snd">${s.soundOn ? i18n.t("on") : i18n.t("off")}</button></div>
      <div class="list-card settings-row"><strong>${escapeHtml(i18n.t("promo_title"))}</strong><div class="settings-actions"><input id="promo-code" class="settings-input" autocomplete="off" placeholder="${escapeHtml(i18n.t("promo_title"))}"><button class="btn btn-amber btn-sm" id="promo-redeem">${escapeHtml(i18n.t("promo_redeem"))}</button></div></div>
      <div class="list-card settings-row"><strong>${i18n.t("save_now")}</strong><div class="settings-actions"><button class="btn btn-green btn-sm" id="set-save" type="button" aria-label="${escapeHtml(i18n.t("save_now"))}">💾</button><button class="btn btn-sm" id="set-export" type="button">${i18n.t("save_export_btn")}</button><button class="btn btn-sm" id="set-import" type="button">${i18n.t("save_import_btn")}</button></div></div>
      <div class="list-card list-card--stacked">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong>🎄 ${escapeHtml(i18n.t("ev_reset_btn"))}</strong>
          <button class="btn btn-amber btn-sm" id="set-reset-event" type="button">🔄 ${escapeHtml(i18n.t("ev_reset_btn"))}</button>
        </div>
        <div style="font-size:11px; color:var(--muted);">${escapeHtml(i18n.t("ev_reset_desc"))}</div>
      </div>
      <div class="list-card list-card--stacked">
        <strong>${i18n.t("ref_section")} · Telegram ID ${escapeHtml(core.club.uid||"—")}</strong>
        <button class="btn btn-amber btn-sm" id="set-share" type="button">📤 ${i18n.t("share_btn")}</button>
        ${refUrl ? `<div style="display:flex; gap:6px; align-items:center;">
          <input id="set-ref-url" type="text" readonly value="${escapeHtml(refUrl)}" aria-label="${escapeHtml(i18n.t("ref_link_label"))}" style="flex:1; min-width:0; font-size:11px; padding:6px 8px; border-radius:8px; border:1px solid var(--border); background:#fff;" />
          <button class="btn btn-sm" id="set-ref-copy" type="button">${i18n.t("ref_copy")}</button>
        </div>` : ""}
        <div style="display:flex; flex-wrap:wrap; gap:10px; font-size:12px;">
          <span>${escapeHtml(i18n.t("ref_count_label"))}: <strong>${escapeHtml(String(core.club.invited)+" · ✓ "+String(core.club.qualified))}</strong></span>
          <span>${escapeHtml(i18n.t("ref_earned_label"))}: <strong>${escapeHtml(String(core.club.qualified*3))} 🐾</strong></span>
        </div>
        ${s.referrerId ? `<div style="font-size:12px;">${i18n.t("ref_invited_by")}: <strong>#${escapeHtml(s.referrerId)}</strong></div>` : ""}
        <div style="font-size:11px; color:var(--muted);">${i18n.t("ref_honest_note")}</div>
      </div>
      ${channelUrl ? `<div class="list-card list-card--stacked">
        <button class="btn btn-amber btn-sm channel-btn" id="set-channel" type="button">📢 ${escapeHtml(i18n.t("channel_btn"))}</button>
        <div style="font-size:11px; color:var(--muted);"><button class="btn btn-sm" id="check-sub" ${core.club.rights.includes('channel')?'disabled':''}>${core.club.rights.includes('channel')?'✓':i18n.t('check_sub')} · ${i18n.t('gift_channel')}</button></div>
      </div>` : ""}
      ${GM.isDebug ? `<div class="list-card"><strong>${i18n.t("open_logs")}</strong><button class="btn btn-amber btn-sm" id="set-log">📋</button></div>` : ""}
      ${GM.isDebug ? `<div class="list-card"><strong>${i18n.t("reset_save")}</strong><button class="btn btn-sm" id="set-wipe">🗑️</button></div>` : ""}
    `);
    $("modal-root").querySelectorAll("[data-set-lang]").forEach(btn => {
      btn.onclick = () => {
        i18n.setLang(btn.dataset.setLang);
        applyStaticI18n();
        updateHeader();
        renderViewport();
        openSettings();
      };
    });
    $("set-snd").onclick = () => { s.soundOn = !s.soundOn; core.saveGame(); openSettings(); };
    async function redeem(btn,code){
      btn.disabled=true;
      try {
        const result=await sdk.redeemPromo(code);
        if(!result.ok) return showToast(i18n.t(result.reason==='channel_subscription_required'?'channel_reward_required':['used','invalid','depleted'].includes(result.reason)?'promo_invalid':'club_retry'));
        const synced=await core.syncCommunity();
        showToast(i18n.t(synced.ok?'gift_'+result.kind:'club_retry'));
        if(btn.isConnected && synced.ok) openSettings();
      } finally {btn.disabled=false;}
    }
    $('promo-redeem').onclick=e=>redeem(e.currentTarget,$('promo-code').value);
    if($('check-sub')) $('check-sub').onclick=e=>redeem(e.currentTarget,'LAPKI5');
    if($('set-channel')) $('set-channel').onclick=()=>sdk.openChannel();
    $('set-save').onclick=()=>{core.saveGame(true);showToast(i18n.t('saved_ok'));};
    if($('set-reset-event')) $('set-reset-event').onclick=openResetEventModal;
    const expBtn = $("set-export");
    if (expBtn && typeof core.exportSaveCode === "function") {
      expBtn.onclick = async () => {
        const code = core.exportSaveCode();
        const copied = sdk && typeof sdk.copyText === "function" ? await sdk.copyText(code) : false;
        if (copied) {
          showToast(i18n.t("save_export_copied"));
        } else {
          openModal(i18n.t("save_export_title"), `
            <div style="font-size:12px; color:var(--muted); margin-bottom:6px;">${i18n.t("save_export_manual")}</div>
            <textarea id="exp-code-box" readonly rows="4" style="width:100%; font-size:11px; padding:8px; border-radius:8px; border:1px solid var(--border); word-break:break-all;">${escapeHtml(code)}</textarea>
            <div style="display:flex; justify-content:flex-end; margin-top:8px;"><button class="btn btn-sm" id="exp-back" type="button">${i18n.t("cancel")}</button></div>
          `);
          const box = $("exp-code-box");
          if (box) { box.focus(); box.select(); }
          if ($("exp-back")) $("exp-back").onclick = openSettings;
        }
      };
    }
    const impBtn = $("set-import");
    if (impBtn && typeof core.importSaveCode === "function") {
      impBtn.onclick = () => {
        openModal(i18n.t("save_import_title"), `
          <textarea id="imp-code-box" rows="4" placeholder="${escapeHtml(i18n.t("save_import_placeholder"))}" style="width:100%; font-size:11px; padding:8px; border-radius:8px; border:1px solid var(--border); word-break:break-all;"></textarea>
          <div id="imp-status" style="font-size:12px; margin-top:6px; color:var(--red);"></div>
          <div style="display:flex; gap:6px; justify-content:flex-end; margin-top:8px;">
            <button class="btn btn-sm" id="imp-cancel" type="button">${i18n.t("cancel")}</button>
            <button class="btn btn-amber btn-sm" id="imp-check" type="button">${i18n.t("save_import_validate")}</button>
            <button class="btn btn-green btn-sm hidden" id="imp-apply" type="button">${i18n.t("save_import_apply")}</button>
          </div>
        `);
        let pendingCode = null;
        if ($("imp-cancel")) $("imp-cancel").onclick = openSettings;
        if ($("imp-check")) $("imp-check").onclick = () => {
          const val = $("imp-code-box") ? $("imp-code-box").value : "";
          const check = core.parseSaveCode(val);
          const stEl = $("imp-status");
          const apEl = $("imp-apply");
          if (!check.ok) {
            pendingCode = null;
            if (stEl) { stEl.style.color = "var(--red)"; stEl.textContent = i18n.t("save_import_err"); }
            if (apEl) apEl.classList.add("hidden");
            return;
          }
          pendingCode = val;
          if (stEl) { stEl.style.color = "var(--green-dark)"; stEl.textContent = i18n.t("save_import_confirm"); }
          if (apEl) apEl.classList.remove("hidden");
        };
        if ($("imp-apply")) $("imp-apply").onclick = () => {
          if (!pendingCode) return;
          const res = core.importSaveCode(pendingCode);
          if (res && res.ok) {
            closeModal();
            updateHeader();
            renderViewport();
            showToast(i18n.t("save_import_ok"));
          } else {
            const stEl = $("imp-status");
            if (stEl) { stEl.style.color = "var(--red)"; stEl.textContent = i18n.t("save_import_err"); }
          }
        };
      };
    }
    const shareBtn = $("set-share");
    if (shareBtn && sdk && typeof sdk.shareFarm === "function") {
      shareBtn.onclick = async () => {
        const analytics = GM.get("analytics");
        if (analytics && typeof analytics.track === "function") analytics.track("share_click", { surface: "settings" });
        const res = await sdk.shareFarm(shareMsg, refUrl);
        if (res && res.mode === "clipboard") showToast(i18n.t("share_copied"));
        else if (!res || !res.ok) showToast(i18n.t("share_failed"));
      };
    }
    const copyRefBtn = $("set-ref-copy");
    if (copyRefBtn && sdk && typeof sdk.copyText === "function") {
      copyRefBtn.onclick = async () => {
        const ok = await sdk.copyText(refUrl);
        showToast(ok ? i18n.t("ref_copied") : i18n.t("share_failed"));
      };
    }
    const sl = $("set-log");
    if (sl) sl.onclick = () => { closeModal(); GM.showLogPanel(); };
    const w = $("set-wipe");
    if (w) w.onclick = () => { core.wipeSave(); closeModal(); };
  }

  function boot() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("reset_event") === "1" && typeof core.resetEventState === "function") {
        core.resetEventState("newyear_2027", { resetBranchUnlock: true });
        params.delete("reset_event");
        const qs = params.toString();
        const cleanUrl = window.location.pathname + (qs ? "?" + qs : "") + (window.location.hash || "");
        if (window.history && typeof window.history.replaceState === "function") {
          window.history.replaceState(null, "", cleanUrl);
        }
        showToast(i18n.t("ev_reset_done"));
      }
    } catch (_) {}
    applyStaticI18n();

    document.querySelectorAll(".nav-btn").forEach(b => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
    $("btn-calendar").onclick = openCalendar;
    $("btn-lab").onclick = openLab;
    $("btn-collection").onclick = () => {
      helperTargetZone = activeZoneId && activeTab === "zone" ? activeZoneId : "wheat";
      openCollection("helpers");
    };
    $("btn-leaderboard").onclick = openLeaderboard;
    $("btn-settings").onclick = openSettings;
    if ($("btn-shop")) $("btn-shop").onclick = openShopModal;
    $("onboarding-banner").addEventListener("click", (e) => {
      if (e.target.closest("#ob-skip")) {
        core.state.onboardStep = 4;
        core.saveGame();
        updateHeader();
      }
    });
    $("modal-root").addEventListener("click", (e) => {
      if (e.target === $("modal-root")) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      const root = $("modal-root");
      const direction = { ArrowLeft:'L', ArrowRight:'R', ArrowUp:'U', ArrowDown:'D' }[e.key];
      if (direction && root.classList.contains('hidden') && document.querySelector('.ice-mail') && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (!e.repeat) iceSession?.slide(direction);
        return;
      }
      if (e.key === "Tab" && !root.classList.contains("hidden")) {
        const focusable = [...root.querySelectorAll("button, a[href], input, select, textarea, [tabindex]")]
          .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length && getComputedStyle(el).visibility === "visible");
        const edge = e.shiftKey ? focusable[0] : focusable[focusable.length - 1];
        if (document.activeElement === edge || !focusable.includes(document.activeElement)) {
          e.preventDefault();
          const target = e.shiftKey ? focusable[focusable.length - 1] : focusable[0];
          target?.focus();
        }
        return;
      }
      if (e.key !== "Escape") return;
      if (!root.classList.contains("hidden")) {
        e.preventDefault();
        closeModal();
      } else {
        const lp = $("boot-log-panel");
        if (lp && !lp.classList.contains("hidden")) lp.classList.add("hidden");
      }
    });

    core.on((type, payload) => {
      if (type === "tick") {
        updateHeader();
        if (activeTab === "map") {
          for (const z of data.ZONES) {
            const el = document.getElementById("mp-" + z.id);
            if (!core.state.zones[z.id].unlocked) {
              $("map-location-" + z.id)?.classList.toggle("can-unlock", core.state.coins >= z.unlockCost);
            }
            if (el) {
              const count = $('count-' + z.id);
              const amount = String(core.state.stock[z.id] || 0);
              if (count && count.textContent !== amount) count.textContent = amount;
              $('map-location-' + z.id).classList.toggle('is-working', !!core.state.zones[z.id].isWorking);
            }
            if (el) el.style.width = `${Math.round(core.state.zones[z.id].progress * 100)}%`;
          }
        } else if (activeTab === "zone") {
          updateZoneSceneLive();
        }
      } else if (type === 'delivery') {
        if (activeTab === 'map') deliver(payload);
      } else if (type === "rebuild" || type === "event") {
        if (activeModal === 'map_bonus' && !core.activeEvent) closeModal();
        updateHeader();
        if (type === "rebuild") renderViewport();
      } else if (type === "leaderboard_refresh") {
        if (activeModal === "leaderboard" && !lbLoading) {
          loadLeaderboardData({ submitOnOpen: false, forceSubmit: false });
        }
      } else if (type === "toast") {
        showToast(payload);
      } else if (type === "offline") {
        openModal(i18n.t("offline_title"), `
          <p style="font-size:13px;">${i18n.t("offline_earned")}</p>
          <div style="font-size:24px; font-weight:900; text-align:center; margin:10px 0;">+${core.fmt(payload.gained)} ${COIN_HTML}</div>
          <button class="btn btn-green" style="width:100%;" id="off-ok">OK</button>
        `);
        $("off-ok").onclick = closeModal;
      }
    });

    updateHeader();
    renderViewport();
    if (typeof core.consumeCorruptRecovered === "function" && core.consumeCorruptRecovered()) {
      showToast(i18n.t("save_corrupt_recovered"));
    }
  }

  return { boot, escapeHtml };
});

