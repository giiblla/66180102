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


  function renderReqChipsHtml(z) {
    const entries = Object.entries(z.req || {});
    if (!entries.length) return "";
    return `<div class="req-chips">${entries.map(([k, v]) => {
      const rz = data.getZone(k);
      const have = core.state.stock[k] || 0;
      const ok = have >= v;
      return `<button type="button" class="req-chip ${ok ? "ok" : "miss"}" data-req-goto="${k}">
        <span>${rz ? rz.icon : ""}</span>
        <span>${i18n.t("zones." + k)}</span>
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
  const headerCache = {};

  const $ = (id) => document.getElementById(id);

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
      if (el) el.title = txt;
    });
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
      const showShop = (sdk && typeof sdk.isTelegram === "function" && sdk.isTelegram()) || GM.isDebug;
      bs.classList.toggle("hidden", !showShop);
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
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    renderViewport();
  }

  function setCachedText(id, text) {
    if (headerCache[id] === text) return;
    headerCache[id] = text;
    const el = $(id);
    if (el) el.textContent = text;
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
    $("dot-calendar").classList.toggle("hidden", !core.canClaimCalendar());
    const labReady = s.labSlots.some(sl => sl && Date.now() >= sl.endsAt);
    $("dot-lab").classList.toggle("hidden", !labReady);
    $("nav-fair").classList.toggle("glow", core.getPendingPaws() > 0);

    const ev = core.getRotatingEvent();
    const ec = $("event-chip");
    ec.classList.remove("hidden");
    setCachedText("event-chip", "🎉 " + i18n.t("events." + ev.id));

    const bc = $("boost-chips");
    const now = Date.now();
    let chips = "";
    if (s.activeBoosts.incomeUntil > now) {
      chips += `<span class="boost-chip">💰×2 ${Math.ceil((s.activeBoosts.incomeUntil - now) / 1000)}s</span>`;
    }
    if (s.activeBoosts.speedUntil > now) {
      chips += `<span class="boost-chip">⚡×2 ${Math.ceil((s.activeBoosts.speedUntil - now) / 1000)}s</span>`;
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

  function renderMap(vp) {
    vp.innerHTML = "";
    const s = core.state;
    if (core.activeEvent) {
      const eb = document.createElement("button");
      eb.className = "map-event-btn";
      eb.textContent = core.activeEvent.kind === "fish" ? i18n.t("ev_fish") :
                       core.activeEvent.kind === "airship" ? i18n.t("ev_airship") :
                       i18n.t("ev_patron");
      eb.onclick = () => { core.claimMapEvent(); if (activeTab === "map") renderMap(vp); };
      vp.appendChild(eb);
    }

    const isIsland = s.activeMapRegion === "island";
    const hero = document.createElement("div");
    hero.className = "hero-banner" + (isIsland ? " island-mode" : "");
    hero.innerHTML = `
      <video class="hero-video-bg" src="assets/${isIsland ? "banquet_island_loop.mp4" : "wheat_field_loop.mp4"}" poster="assets/${isIsland ? "banquet_island.webp" : "header_bg.webp"}" autoplay loop muted playsinline></video>
      <div class="hero-banner-text">
        <div class="hero-banner-title">${isIsland ? i18n.t("region_island") : i18n.t("app_title")}</div>
        <div class="hero-banner-sub">${isIsland ? i18n.t("island_sub") : i18n.t("app_sub")}</div>
      </div>
      ${isIsland ? "" : `<div class="cat-video-pip"><video src="assets/cat_farmer_loop.mp4" poster="assets/cat_farmer.png" autoplay loop muted playsinline></video></div>`}
    `;
    vp.appendChild(hero);

    const rBar = document.createElement("div");
    rBar.className = "region-bar";
    rBar.innerHTML = `
      <button class="region-btn ${s.activeMapRegion === "farm" ? "active" : ""}" data-reg="farm">${i18n.t("region_farm")}</button>
      <button class="region-btn island ${s.activeMapRegion === "island" ? "active" : ""}" data-reg="island">${i18n.t("region_island")}</button>
    `;
    rBar.querySelectorAll("button").forEach(b => {
      b.onclick = () => { s.activeMapRegion = b.dataset.reg; core.saveGame(); renderViewport(); };
    });
    vp.appendChild(rBar);

    const grid = document.createElement("div");
    grid.className = "map-grid" + (isIsland ? " island-grid" : "");
    const list = data.ZONES.filter(z => z.region === s.activeMapRegion);

    for (const z of list) {
      const zs = s.zones[z.id];
      const ms = core.getMilestoneInfo(zs.level);
      const card = document.createElement("div");
      card.className = "zone-card" + (zs.unlocked ? "" : " locked");
      card.dataset.zid = z.id;
      card.innerHTML = `
        ${z.tier === 4 ? `<span class="map-tier4-badge">T4</span>` : ""}
        ${zs.unlocked && ms.stars > 0 ? `<span class="zone-stars">${STAR_HTML}${ms.stars}</span>` : ""}
        <div class="zone-cat-badge tint-${z.id}"><img src="assets/cat_farmer.png" alt="" /></div>
        <div class="zone-mini-svg">${z.id === "wheat"
          ? `<div class="zone-mini-img-wrap" style="background-image:url('assets/wheat_field_bg.webp')"></div>`
          : FARM_ART_ZONES.has(z.id)
          ? `<div class="zone-mini-img-wrap" style="background-image:url('assets/zone_${z.id}.webp')"></div>`
          : ISLAND_ART_ZONES.has(z.id)
          ? `<div class="zone-mini-img-wrap" style="background-image:url('assets/zone_${z.id}.webp')"></div>`
          : svg.miniScene(z)}</div>
        <div class="zone-card-title">
          <span>${i18n.t("zones." + z.id)}</span>
          <span>${zs.unlocked ? i18n.t("lvl") + zs.level : LOCK_HTML}</span>
        </div>
        <div class="zone-card-sub">
          ${zs.unlocked
            ? `${COIN_HTML} ${core.fmt(core.getZoneUnitPrice(z))} · ${BOX_HTML} ${s.stock[z.id] || 0}`
            : `${i18n.t("unlock")}: ${core.fmt(z.unlockCost)} ${COIN_HTML}`}
        </div>
        ${zs.unlocked ? `<div class="pbar"><div class="pbar-fill" id="mp-${z.id}"></div></div>` : ""}
      `;
      card.onclick = () => {
        if (zs.unlocked) {
          switchTab("zone", z.id);
        } else if (core.unlockZone(z.id)) {
          showToast(`✨ ${i18n.t("zones." + z.id)}!`);
        } else {
          showToast(`${core.fmt(z.unlockCost)} 💰`);
        }
      };
      grid.appendChild(card);
    }
    if (!isIsland) {
      const teaser = document.createElement("div");
      teaser.className = "zone-card island-teaser-card";
      teaser.innerHTML = `
        <div class="zone-mini-svg"><div class="zone-mini-img-wrap" style="background-image:url('assets/banquet_island.webp')"></div></div>
        <div class="zone-card-title">
          <span>${i18n.t("region_island")}</span>
          <span>→</span>
        </div>
        <div class="zone-card-sub">${i18n.t("island_sub")}</div>
      `;
      teaser.onclick = () => { s.activeMapRegion = "island"; core.saveGame(); renderViewport(); };
      grid.appendChild(teaser);
    }
    vp.appendChild(grid);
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
        <strong>${z.icon} ${i18n.t("zones." + z.id)}</strong>
        <span class="badge">${i18n.t("lvl")} ${zs.level} / ${ms.maxed ? "MAX" : ms.next}</span>
      </div>
      <div class="scene-stage" id="z-stage">${z.id === "wheat"
        ? `<div class="art-stage-contain" style="background-image:url('assets/wheat_field_bg.webp')"><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : FARM_ART_ZONES.has(z.id)
        ? `<div class="art-stage-framed"><div class="art-stage-blur" style="background-image:url('assets/zone_${z.id}.webp')"></div><img class="art-stage-fg" src="assets/zone_${z.id}.webp" alt="" /><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : ISLAND_ART_ZONES.has(z.id)
        ? `<div class="art-stage-contain" style="background-image:url('assets/zone_${z.id}.webp')"><span class="art-stage-badge">✨ ${i18n.t("tap_boost")}</span><div class="stage-cat-pip" id="sc-worker-cat"><video src="${getCatVideoForZone(z.id)}" autoplay loop muted playsinline></video></div></div>`
        : svg.zoneScene(z)}</div>
      <div class="zone-panel">
        <div class="row-between">
          <span>${COIN_HTML} ${core.fmt(core.getZoneUnitPrice(z))} / ${core.getZoneCycleTime(z).toFixed(1)}s</span>
          <button class="toggle-btn ${core.state.autoSell[z.id] ? "on" : ""}" id="z-autosell">${i18n.t("auto_sell")}</button>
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
    wrap.querySelector("#z-autosell").onclick = (e) => {
      core.state.autoSell[z.id] = !core.state.autoSell[z.id];
      e.currentTarget.classList.toggle("on", core.state.autoSell[z.id]);
      core.saveGame();
    };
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
    const waiting = zs.progress === 0 && !zs.isWorking && !core.hasReq(z.req);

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
    if (reqBox && Object.keys(z.req || {}).length > 0) {
      const key = Object.entries(z.req).map(([k, v]) => `${k}:${core.state.stock[k] || 0}/${v}`).join(",");
      if (reqBox.dataset.key !== key) {
        reqBox.dataset.key = key;
        reqBox.innerHTML = renderReqChipsHtml(z);
      }
    }
    if (sceneCache.shortage) {
      sceneCache.shortage.innerHTML = waiting
        ? `<div class="shortage-box"><strong>${i18n.t("need_ing")}</strong></div>`
        : "";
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
      card.className = "list-card";
      card.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${z.icon} ${i18n.t("zones." + z.id)} · ${i18n.t("lvl")} ${zs.level} ${ms.stars ? STAR_HTML + ms.stars : ""}</div>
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
    statsBtn.innerHTML = `📊 ${i18n.t("stats_btn")}`;
    statsBtn.onclick = openStatsModal;
    vp.appendChild(statsBtn);
    const plat = sdk && typeof sdk.getPlatform === "function" ? sdk.getPlatform() : "web";
    if (plat === "telegram" || GM.isDebug) {
      const shopBtn = document.createElement("button");
      shopBtn.className = "btn btn-amber shop-open-btn";
      shopBtn.innerHTML = `🐾 ${i18n.t("shop_btn")}`;
      shopBtn.onclick = openShopModal;
      vp.appendChild(shopBtn);
    }

    for (const z of data.ZONES) {
      const zs = core.state.zones[z.id];
      if (!zs.unlocked) continue;
      const st = core.state.stock[z.id] || 0;
      const res = core.getReserveFor(z.id);
      const card = document.createElement("div");
      card.className = "list-card";
      card.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${z.icon} ${i18n.t("zones." + z.id)} <span class="badge">${BOX_HTML} ${st}</span> ${res > 0 ? `<span class="badge">${i18n.t("reserve")}: ${res}</span>` : ""}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(core.getZoneUnitPrice(z))} ${i18n.t("per_unit")}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-end;">
          <button class="toggle-btn ${core.state.autoSell[z.id] ? "on" : ""}" data-as="1">${i18n.t("auto_sell")}</button>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-sm" data-s1="1" ${st < 1 ? "disabled" : ""}>-1</button>
            <button class="btn btn-amber btn-sm" data-sa="1" ${st < 1 ? "disabled" : ""}>ALL</button>
          </div>
        </div>
      `;
      card.querySelector("[data-as]").onclick = () => { core.state.autoSell[z.id] = !core.state.autoSell[z.id]; core.saveGame(); renderViewport(); };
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
      vc.className = "list-card";
      vc.style.background = "#fffbeb";
      vc.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title"><span class="badge badge-vip">${i18n.t("vip_order")}</span> ${z.icon} ${i18n.t("zones." + z.id)} ×${v.qty}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(v.pay)} ${v.paws ? ` + 🐾${v.paws}` : ""} · ${BOX_HTML} ${s.stock[v.zoneId] || 0}/${v.qty}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:4px;">
          <button class="btn btn-amber btn-sm" id="vip-done" ${ok ? "" : "disabled"}>${i18n.t("complete")}</button>
          <button class="btn btn-sm" id="vip-ad">${i18n.t("refresh_ad")}</button>
        </div>
      `;
      vc.querySelector("#vip-done").onclick = () => { core.completeOrder(null, true); renderViewport(); };
      vc.querySelector("#vip-ad").onclick = () => sdk.showRewarded(() => {
        s.vipOrder = null;
        core.ensureOrders();
        core.playSfx("buy");
        core.saveGame();
        renderViewport();
      }, null, () => showToast(i18n.t("ad_unavailable")));
      vp.appendChild(vc);
    }

    for (const o of s.orders) {
      const z = data.getZone(o.zoneId);
      const ok = (s.stock[o.zoneId] || 0) >= o.qty;
      const c = document.createElement("div");
      c.className = "list-card";
      c.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${z.icon} ${i18n.t("zones." + z.id)} ×${o.qty}</div>
          <div class="list-card-sub">${COIN_HTML} ${core.fmt(o.pay)} · ${BOX_HTML} ${s.stock[o.zoneId] || 0}/${o.qty}</div>
        </div>
        <button class="btn btn-green btn-sm" ${ok ? "" : "disabled"}>${i18n.t("complete")}</button>
      `;
      c.querySelector("button").onclick = () => { if (core.completeOrder(o.id)) renderViewport(); };
      vp.appendChild(c);
    }
  }

  function renderTech(vp) {
    for (const tDef of data.TECHS) {
      const cur = core.state.tech[tDef.id] || 0;
      const locked = core.state.totalEarned < tDef.gate;
      const maxed = cur >= tDef.max;
      const cost = Math.round(tDef.cost * Math.pow(tDef.mult, cur));
      const c = document.createElement("div");
      c.className = "list-card";
      c.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${i18n.getLang() === "ru" ? tDef.nameRu : tDef.nameEn} (${cur}/${tDef.max})</div>
          <div class="list-card-sub">${locked ? `${LOCK_HTML} ${core.fmt(tDef.gate)}` : (i18n.getLang() === "ru" ? tDef.descRu : tDef.descEn)}</div>
        </div>
        <button class="btn btn-teal btn-sm" ${locked || maxed || core.state.coins < cost ? "disabled" : ""}>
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
    box.className = "zone-panel";
    box.style.marginTop = "0";
    box.style.marginBottom = "10px";
    box.innerHTML = `
      <h3 style="margin:0 0 4px;">🎪 ${i18n.t("fair_title")}</h3>
      <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${i18n.t("fair_desc")}</div>
      <div class="row-between">
        <strong>🐾 ${s.goldenPaws} (+${gain})</strong>
        <button class="btn btn-amber" id="fair-reset" ${gain > 0 ? "" : "disabled"}>${i18n.t("fair_btn")} +${gain} 🐾</button>
      </div>
      ${gain === 0 ? `<div style="font-size:11px; color:var(--muted); margin-top:6px;">${i18n.t("fair_need")} (${core.fmt(s.runEarned)}/150K)</div>` : ""}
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

    for (const tDef of data.TALENTS) {
      const cur = s.talents[tDef.id] || 0;
      const maxed = cur >= tDef.max;
      const c = document.createElement("div");
      c.className = "list-card";
      c.innerHTML = `
        <div class="list-card-info">
          <div class="list-card-title">${i18n.getLang() === "ru" ? tDef.nameRu : tDef.nameEn} (${cur}/${tDef.max})</div>
          <div class="list-card-sub">${i18n.getLang() === "ru" ? tDef.descRu : tDef.descEn}</div>
        </div>
        <button class="btn btn-amber btn-sm" ${maxed || s.goldenPaws < tDef.cost ? "disabled" : ""}>${maxed ? "MAX" : tDef.cost + " 🐾"}</button>
      `;
      c.querySelector("button").onclick = () => { if (core.buyTalent(tDef.id)) renderViewport(); };
      vp.appendChild(c);
    }
  }

  function openModal(title, html) {
    const root = $("modal-root");
    root.classList.remove("hidden");
    root.innerHTML = `
      <div class="modal-box">
        <div class="modal-head">
          <h3>${title}</h3>
          <button class="btn btn-sm" id="modal-close">✕</button>
        </div>
        <div id="modal-body">${html}</div>
      </div>
    `;
    $("modal-close").onclick = closeModal;
  }

  function closeModal() {
    $("modal-root").classList.add("hidden");
    $("modal-root").innerHTML = "";
  }

  function openCalendar() {
    const s = core.state;
    const can = core.canClaimCalendar();
    const curDay = (s.loginStreak % 7) + 1;
    const rows = data.LOGIN_REWARDS.map(r => {
      const label = [r.coins ? `${r.coins} ${COIN_HTML}` : "", r.paws ? `${r.paws} 🐾` : "", r.boost ? `×2 ${r.boost}s` : ""].filter(Boolean).join(" + ");
      return `<div class="list-card" style="opacity:${r.day === curDay ? 1 : 0.72}">
        <strong>${i18n.t("day_label")} ${r.day}</strong><span>${label}</span>
      </div>`;
    }).join("");
    openModal(i18n.t("calendar_title"), rows + (can ? `
      <div class="row-between" style="margin-top:8px;">
        <button class="btn btn-green" id="cal-claim">${i18n.t("claim")}</button>
        <button class="btn btn-amber" id="cal-2x">${i18n.t("double_ad")}</button>
      </div>` : `<div style="text-align:center; font-weight:800; color:var(--green-dark);">${i18n.t("claimed")}</div>`));
    if (can) {
      $("cal-claim").onclick = () => { core.claimCalendar(false); closeModal(); updateHeader(); };
      $("cal-2x").onclick = () => sdk.showRewarded(() => { core.claimCalendar(true); closeModal(); updateHeader(); }, null, () => showToast(i18n.t("ad_unavailable")));
    }
  }

  function openLab() {
    const s = core.state;
    const now = Date.now();
    let html = s.labSlots.map((sl, idx) => {
      if (!sl) {
        return `<div class="list-card"><div class="list-card-info"><div class="list-card-title">${i18n.t("lab_slot")} ${idx + 1}</div>
          <div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:4px;">
            ${data.LAB_OPTIONS.map(o => `<button class="btn btn-sm" data-lab="${idx}:${o.id}">${i18n.getLang() === "ru" ? o.nameRu : o.nameEn}</button>`).join("")}
          </div></div></div>`;
      }
      const left = Math.max(0, Math.ceil((sl.endsAt - now) / 1000));
      const opt = data.LAB_OPTIONS.find(x => x.id === sl.optId);
      return `<div class="list-card">
        <div class="list-card-info">
          <div class="list-card-title">${i18n.getLang() === "ru" ? opt.nameRu : opt.nameEn}</div>
          <div class="list-card-sub">${left === 0 ? i18n.t("lab_ready") : `${left}s`}</div>
        </div>
        ${left === 0
          ? `<button class="btn btn-green btn-sm" data-labclaim="${idx}">${i18n.t("claim")}</button>`
          : `<button class="btn btn-amber btn-sm" data-labspeed="${idx}">${i18n.t("lab_speedup")}</button>`}
      </div>`;
    }).join("");
    openModal(i18n.t("lab_title"), html);

    $("modal-body").querySelectorAll("[data-lab]").forEach(b => {
      b.onclick = () => {
        const [i, oid] = b.dataset.lab.split(":");
        const opt = data.LAB_OPTIONS.find(x => x.id === oid);
        s.labSlots[Number(i)] = { optId: oid, endsAt: Date.now() + opt.sec * 1000 };
        core.saveGame();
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
        }, null, () => showToast(i18n.t("ad_unavailable")));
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
      body += `<div class="row-between" style="margin-bottom:8px;">
        <button class="btn btn-green btn-sm" id="rec-coin">${i18n.t("recruit_coin")} (1.5K ${COIN_HTML})</button>
        <button class="btn btn-amber btn-sm" id="rec-ad">${i18n.t("recruit_ad")}</button>
      </div>`;
      body += `<div style="font-size:11px; font-weight:800; color:var(--muted); margin:0 0 4px;">${i18n.t("helper_target")}</div>
        <div class="tab-strip" style="flex-wrap:wrap; gap:4px;">${unlockedZones.map(z =>
          `<button class="btn btn-sm ${targetZone === z.id ? "btn-amber" : ""}" data-target="${z.id}">${z.icon} ${i18n.t("zones." + z.id)}</button>`
        ).join("")}</div>`;
      body += data.HELPERS.map(h => {
        const lv = s.ownedHelpers[h.id] || 0;
        return `<div class="list-card">
          <div class="list-card-info">
            <div class="list-card-title">${h.emoji} ${i18n.getLang() === "ru" ? h.nameRu : h.nameEn} (${i18n.t("helper_rarity." + h.rarity)}) ${lv ? i18n.t("lvl") + lv : ""}</div>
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
            <div class="list-card-title">${d.emoji} ${i18n.getLang() === "ru" ? d.nameRu : d.nameEn}</div>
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
            <div class="list-card-title">${i18n.getLang() === "ru" ? f.nameRu : f.nameEn} (${tier}/3)</div>
            <div class="list-card-sub">${core.fmt(val)} / ${core.fmt(target)}</div>
          </div>
          <button class="btn btn-amber btn-sm" data-ach="${f.id}" ${can ? "" : "disabled"}>${tier >= 3 ? "MAX" : `${f.rewards[tier]} ${COIN_HTML}`}</button>
        </div>`;
      }).join("");
    }

    openModal(i18n.t("col_title"), body);
    $("modal-body").querySelectorAll("[data-cs]").forEach(b => b.onclick = () => openCollection(b.dataset.cs));
    if ($("rec-coin")) $("rec-coin").onclick = () => {
      if (s.coins < 1500) return showToast(i18n.t("need_coins_short") + " 💰");
      s.coins -= 1500;
      const pick = data.HELPERS[Math.floor(Math.random() * data.HELPERS.length)];
      s.ownedHelpers[pick.id] = (s.ownedHelpers[pick.id] || 0) + 1;
      showToast(`${pick.emoji} ${i18n.getLang() === "ru" ? pick.nameRu : pick.nameEn}!`);
      core.saveGame();
      openCollection("helpers");
    };
    if ($("rec-ad")) $("rec-ad").onclick = () => sdk.showRewarded(() => {
      const pick = data.HELPERS[Math.floor(Math.random() * data.HELPERS.length)];
      s.ownedHelpers[pick.id] = (s.ownedHelpers[pick.id] || 0) + 1;
      showToast(`${pick.emoji} ${i18n.getLang() === "ru" ? pick.nameRu : pick.nameEn}!`);
      core.saveGame();
      openCollection("helpers");
    }, null, () => showToast(i18n.t("ad_unavailable")));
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



  async function openShopModal() {
    const s = core.state;
    const isTg = sdk && typeof sdk.isTelegram === "function" && sdk.isTelegram();
    const backendReady = sdk && typeof sdk.hasStarsBackend === "function" && sdk.hasStarsBackend();
    const products = await sdk.getCatalog();

    if (isTg && !backendReady && !GM.isDebug) {
      const rows = products.map(p => `<div class="shop-card">
        <div class="shop-card-info">
          <div class="shop-card-title">${p.icon || "🐾"} ${p.title}</div>
          <div class="shop-card-desc">${p.desc || ""}</div>
        </div>
        <button class="btn btn-amber btn-sm" disabled>${p.price}</button>
      </div>`).join("");
      const notice = `<div style="font-size:12px; font-weight:800; color:var(--accent-dark); text-align:center; padding:8px; background:#fef3c7; border:2px solid #f59e0b; border-radius:12px; margin-bottom:8px;">★ ${i18n.t("shop_coming_soon")}</div>`;
      openModal(i18n.t("shop_title"), notice + rows);
      return;
    }

    if (!isTg && !GM.isDebug) {
      return;
    }

    const rows = products.map(p => {
      const owned = p.id === "no_ads" && s.noAds;
      return `<div class="shop-card">
        <div class="shop-card-info">
          <div class="shop-card-title">${p.icon || "🐾"} ${p.title}</div>
          <div class="shop-card-desc">${p.desc || ""}</div>
        </div>
        <button class="btn btn-amber btn-sm" data-buy="${p.id}" ${owned ? "disabled" : ""}>${owned ? "✓" : p.price}</button>
      </div>`;
    }).join("");

    const note = GM.isDebug
      ? `<div style="font-size:11px; color:var(--muted); text-align:center; margin-top:6px;">${i18n.t("shop_demo_note")}</div>`
      : "";

    openModal(i18n.t("shop_title"), rows + note);

    $("modal-body").querySelectorAll("[data-buy]").forEach(btn => {
      btn.onclick = async () => {
        const pid = btn.dataset.buy;
        btn.disabled = true;
        try {
          const res = await sdk.buyItem(pid);
          if (res && res.ok) {
            core.grantPurchase(pid);
            updateHeader();
            openShopModal();
          } else {
            btn.disabled = false;
            const msg = res && res.reason === "coming_soon"
              ? i18n.t("shop_coming_soon")
              : (res && res.reason === "unavailable" ? i18n.t("shop_unavailable") : i18n.t("shop_cancelled"));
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
    const isRu = i18n.getLang() === "ru";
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
          <span>${z.icon} ${i18n.t("zones." + z.id)}</span>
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

  function openLeaderboard() {
    const s = core.state;
    const rows = [
      { name: "👑 MochiKing", score: Math.max(42, s.totalGoldenPaws + 18) },
      { name: "🐟 FisherCat", score: Math.max(20, s.totalGoldenPaws + 7) },
      { name: "⭐ You", score: s.totalGoldenPaws },
      { name: "🥐 BakerMilo", score: Math.max(0, s.totalGoldenPaws - 2) }
    ].sort((a, b) => b.score - a.score);
    openModal(i18n.t("lb_title"), `<div class="modal-cat-corner"><img src="assets/cat_farmer.png" alt="" /><span>${i18n.t("lb_top_cats")}</span></div>
      <div style="font-size:11px; color:var(--muted); margin-bottom:8px;">${i18n.t("lb_guest")}</div>
      ${rows.map((r, i) => `<div class="list-card"><strong>#${i + 1} ${r.name}</strong><span>🐾 ${r.score}</span></div>`).join("")}
    `);
  }

  function openSettings() {
    const s = core.state;
    openModal(i18n.t("settings_title"), `
      <div class="list-card"><strong>${i18n.t("lang")}</strong><button class="btn btn-sm" id="set-lang">${i18n.getLang().toUpperCase()}</button></div>
      <div class="list-card"><strong>${i18n.t("sound")}</strong><button class="btn btn-sm" id="set-snd">${s.soundOn ? i18n.t("on") : i18n.t("off")}</button></div>
      <div class="list-card"><strong>${i18n.t("save_now")}</strong><button class="btn btn-green btn-sm" id="set-save">💾</button></div>
      ${GM.isDebug ? `<div class="list-card"><strong>${i18n.t("open_logs")}</strong><button class="btn btn-amber btn-sm" id="set-log">📋</button></div>` : ""}
      ${GM.isDebug ? `<div class="list-card"><strong>${i18n.t("reset_save")}</strong><button class="btn btn-sm" id="set-wipe">🗑️</button></div>` : ""}
    `);
    $("set-lang").onclick = () => {
      i18n.setLang(i18n.getLang() === "ru" ? "en" : "ru");
      applyStaticI18n();
      renderViewport();
      openSettings();
    };
    $("set-snd").onclick = () => { s.soundOn = !s.soundOn; core.saveGame(); openSettings(); };
    $("set-save").onclick = () => { core.saveGame(true); showToast(i18n.t("saved_ok")); };
    const sl = $("set-log");
    if (sl) sl.onclick = () => { closeModal(); GM.showLogPanel(); };
    const w = $("set-wipe");
    if (w) w.onclick = () => { core.wipeSave(); closeModal(); };
  }

  function boot() {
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
      if (e.key !== "Escape") return;
      if (!$("modal-root").classList.contains("hidden")) {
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
            if (el) el.style.width = `${Math.round(core.state.zones[z.id].progress * 100)}%`;
          }
        } else if (activeTab === "zone") {
          updateZoneSceneLive();
        }
      } else if (type === "rebuild" || type === "event") {
        updateHeader();
        if (activeTab === "map" || type === "rebuild") renderViewport();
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
  }

  return { boot };
});
