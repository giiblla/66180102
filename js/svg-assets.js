window.GameModules.register("svg", () => {
  function miniScene(zone) {
    const id = zone.id;
    const isIsland = zone.region === "island";
    const sky = isIsland ? "#99f6e4" : "#bae6fd";
    const ground = isIsland ? "#fde68a" : "#bbf7d0";
    return `<svg viewBox="0 0 180 86" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <rect width="180" height="54" fill="${sky}"/>
      <rect y="52" width="180" height="34" fill="${ground}"/>
      <circle cx="152" cy="18" r="10" fill="#fde047" opacity="0.9"/>
      <g id="m-${id}-icon" transform="translate(90, 44)">
        <circle r="24" fill="${zone.color}" stroke="#6e4526" stroke-width="3"/>
        <text y="9" text-anchor="middle" font-size="24">${zone.icon}</text>
      </g>
    </svg>`;
  }

  function zoneScene(zone, rawWaitLabel) {
    const id = zone.id;
    const isIsland = zone.region === "island";
    const skyTop = isIsland ? "#5eead4" : "#7dd3fc";
    const skyBot = isIsland ? "#fef9c3" : "#e0f2fe";
    const floor = isIsland ? "#f5d08a" : "#86efac";
    return `<svg viewBox="0 0 420 240" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="z-${id}-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${skyTop}"/>
          <stop offset="100%" stop-color="${skyBot}"/>
        </linearGradient>
      </defs>
      <rect width="420" height="162" fill="url(#z-${id}-sky)"/>
      <rect y="162" width="420" height="78" fill="${floor}"/>
      <line x1="0" y1="162" x2="420" y2="162" stroke="#6e4526" stroke-width="3"/>

      <!-- Soft clouds -->
      <g fill="#ffffff" opacity="0.85">
        <ellipse cx="86" cy="44" rx="34" ry="13"/>
        <ellipse cx="106" cy="36" rx="22" ry="11"/>
        <ellipse cx="326" cy="52" rx="38" ry="14"/>
      </g>

      <!-- Workstation backdrop -->
      <g transform="translate(274, 96)">
        <rect x="0" y="20" width="116" height="58" rx="10" fill="${zone.color}" stroke="#6e4526" stroke-width="3"/>
        <rect x="-8" y="8" width="132" height="18" rx="6" fill="#d97706" stroke="#6e4526" stroke-width="2.5"/>
        <text x="58" y="59" text-anchor="middle" font-size="30">${zone.icon}</text>
      </g>

      <!-- Working Cat (always behind counter with clean fill="none" mouth) -->
      <g id="sc-${id}-cat" transform="translate(118, 92)">
        <ellipse cx="36" cy="96" rx="30" ry="7" fill="#3d2412" opacity="0.2"/>
        <g id="sc-${id}-tail">
          <path d="M58 80 C76 74, 78 52, 66 46" fill="none" stroke="#f59e0b" stroke-width="7" stroke-linecap="round"/>
        </g>
        <ellipse cx="36" cy="74" rx="24" ry="20" fill="#fde68a" stroke="#6e4526" stroke-width="3"/>
        <path d="M16 40 L12 18 L30 30 Z" fill="#fde68a" stroke="#6e4526" stroke-width="3" stroke-linejoin="round"/>
        <path d="M56 40 L60 18 L42 30 Z" fill="#fde68a" stroke="#6e4526" stroke-width="3" stroke-linejoin="round"/>
        <ellipse cx="36" cy="46" rx="25" ry="20" fill="#fde68a" stroke="#6e4526" stroke-width="3"/>
        <circle cx="27" cy="46" r="3.6" fill="#3d2412"/>
        <circle cx="45" cy="46" r="3.6" fill="#3d2412"/>
        <circle cx="28.2" cy="44.8" r="1.2" fill="#fff"/>
        <circle cx="46.2" cy="44.8" r="1.2" fill="#fff"/>
        <ellipse cx="20" cy="51" rx="4" ry="2.2" fill="#f87171" opacity="0.65"/>
        <ellipse cx="52" cy="51" rx="4" ry="2.2" fill="#f87171" opacity="0.65"/>
        <path d="M33 50 L36 53 L39 50 Z" fill="#fb7185"/>
        <path d="M31 55 C33 58 35.5 57 36 54.5 C36.5 57 39 58 41 55" fill="none" stroke="#6e4526" stroke-width="2" stroke-linecap="round"/>
      </g>

      <!-- Counter in front of cat -->
      <rect x="78" y="168" width="168" height="22" rx="6" fill="#d49557" stroke="#6e4526" stroke-width="2.5"/>

      <!-- Flying product & sparkles -->
      <g id="sc-${id}-prod" opacity="0" transform="translate(162, 152)">
        <text text-anchor="middle" font-size="26">${zone.icon}</text>
      </g>
      <g id="sc-${id}-spark" opacity="0" transform="translate(332, 92)">
        <path d="M0 -13 L3 -3 L13 0 L3 3 L0 13 L-3 3 L-13 0 L-3 -3 Z" fill="#fde047" stroke="#b45309" stroke-width="1.4"/>
      </g>

      <!-- Waiting badge -->
      <g id="sc-${id}-wait" opacity="0" transform="translate(210, 56)">
        <rect x="-54" y="-16" width="108" height="32" rx="12" fill="#fff1f2" stroke="#ef4444" stroke-width="2.5"/>
        <text y="5" text-anchor="middle" font-size="13" font-weight="900" fill="#b91c1c">${rawWaitLabel || "⏳ Raw!"}</text>
      </g>
    </svg>`;
  }

  return { miniScene, zoneScene };
});
