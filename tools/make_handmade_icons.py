from pathlib import Path

# Hand-painted product discs used inside farm signs.
ITEMS = {
    "wheat": ("#d9a441", "wheat", "Пшеница"),
    "milk": ("#f4eee0", "milk", "Молоко"),
    "fish": ("#719bb5", "fish", "Рыба"),
    "rice": ("#d8c47e", "rice", "Рис"),
    "bun": ("#c77d45", "bun", "Булка"),
    "cheese": ("#e8b84c", "cheese", "Сыр"),
    "nori": ("#52795c", "nori", "Нори"),
    "tomato": ("#d8664f", "tomato", "Томат"),
    "flour": ("#eee0c2", "sack", "Мука"),
    "sugar": ("#f4e3cf", "jar", "Сахар"),
    "egg": ("#f0d7a4", "egg", "Яйцо"),
    "herb": ("#719b62", "leaf", "Базилик"),
    "sauce": ("#b64d3e", "bottle", "Соус"),
    "dough": ("#d5a06e", "dough", "Тесто"),
    "pasta": ("#d6a64f", "pasta", "Паста"),
    "pizza": ("#d37a43", "pizza", "Пицца"),
    "veggie": ("#7aa05b", "salad", "Салат"),
    "ramen": ("#d6a25f", "bowl", "Рамен"),
    "cake": ("#d38b9b", "cake", "Торт"),
    "pie": ("#c7834d", "pie", "Пирог"),
    "gelato": ("#b7d6c6", "gelato", "Джелато"),
    "matcha": ("#80a66d", "tea", "Матча"),
    "cocoa": ("#8b5a48", "cup", "Какао"),
    "berry": ("#a85568", "berry", "Ягоды"),
    "sushi": ("#d17b52", "sushi", "Суши"),
    "banquet": ("#c89b5d", "plate", "Банкет"),
    "bento": ("#9b7955", "bento", "Бенто"),
}

SHAPES = {
    "wheat": '<path d="M64 91V35M64 49c-11 0-16-6-16-13 8 0 14 4 16 13Zm0 0c11 0 16-6 16-13-8 0-14 4-16 13Zm0 16c-11 0-16-6-16-13 8 0 14 4 16 13Zm0 0c11 0 16-6 16-13-8 0-14 4-16 13Zm0 16c-11 0-16-6-16-13 8 0 14 4 16 13Zm0 0c11 0 16-6 16-13-8 0-14 4-16 13Z" fill="#fff6d5" stroke="#6f4729" stroke-width="2.5" stroke-linejoin="round"/>',
    "milk": '<path d="M47 45h34v43c0 4-3 7-7 7H54c-4 0-7-3-7-7V45Z" fill="#fffff5" stroke="#765238" stroke-width="2.5"/><path d="M47 45l9-13h16l9 13H47Z" fill="#e9e5d8" stroke="#765238" stroke-width="2.5" stroke-linejoin="round"/><path d="M56 55h16v22H56Z" fill="#90b6c8"/><path d="M59 62h10M59 68h10" stroke="#fffdf0" stroke-width="2" stroke-linecap="round"/>',
    "fish": '<path d="M30 62c14-17 38-20 55-5 7 6 10 11 13 14-5 1-10 5-15 10-16 13-38 8-53-9l-9-5 9-5Z" fill="#afd3dd" stroke="#38596a" stroke-width="2.5" stroke-linejoin="round"/><circle cx="73" cy="57" r="2.8" fill="#31404c"/><path d="M86 59c6-8 10-9 13-9-1 5-4 9-11 12" fill="#7faebe" stroke="#38596a" stroke-width="2" stroke-linejoin="round"/><path d="M45 71c7-1 13 1 20 5" fill="none" stroke="#fff8e8" stroke-width="2" opacity=".8"/>',
    "rice": '<path d="M36 61c6-12 17-17 28-17s22 5 28 17c1 2 0 4-2 4H38c-2 0-3-2-2-4Z" fill="#fffaf0" stroke="#765238" stroke-width="2.5"/><path d="M29 65h70c-1 18-15 28-35 28S30 83 29 65Z" fill="#d9b35a" stroke="#765238" stroke-width="2.5"/><path d="M45 55l6-9M62 51l3-11M79 55l-6-9" stroke="#fff8e6" stroke-width="3" stroke-linecap="round"/>',
    "bun": '<path d="M34 69c0-19 12-32 30-32s30 13 30 32c0 13-12 22-30 22S34 82 34 69Z" fill="#e2a965" stroke="#69452d" stroke-width="2.5"/><path d="M43 55c4-9 12-13 21-13 10 0 18 4 22 13" fill="none" stroke="#ffe0a7" stroke-width="5" stroke-linecap="round"/><path d="M50 64l8 7M71 61l9 8M60 73l9 5" stroke="#9b592f" stroke-width="2.5" stroke-linecap="round"/>',
    "cheese": '<path d="M32 60l53-21 14 10v24L48 94 32 80V60Z" fill="#f0c553" stroke="#6e4b2f" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 60l16 20v14M48 80l51-7M85 39v34" fill="none" stroke="#6e4b2f" stroke-width="2.5"/><circle cx="61" cy="63" r="4" fill="#d49f38"/><circle cx="76" cy="76" r="2.5" fill="#d49f38"/>',
    "nori": '<path d="M42 36h45l-4 61H46l-4-61Z" fill="#315543" stroke="#233b31" stroke-width="2.5"/><path d="M52 43c4-8 21-9 26 0" fill="none" stroke="#9bbb78" stroke-width="4" stroke-linecap="round"/><path d="M54 60c5 3 17 3 22-1M53 74c6 3 18 3 24-2" fill="none" stroke="#739770" stroke-width="2" opacity=".8"/>',
    "tomato": '<circle cx="63" cy="68" r="26" fill="#e56b50" stroke="#703d2e" stroke-width="2.5"/><path d="M63 42l-9-9 13 5 10-7-5 12 11 1-15 6-9-2-11-2 15-4Z" fill="#6e944e" stroke="#3d6036" stroke-width="2" stroke-linejoin="round"/><path d="M47 58c3-5 8-8 13-9" fill="none" stroke="#ffe0ba" stroke-width="3" stroke-linecap="round" opacity=".65"/>',
    "sack": '<path d="M42 47l8-11h28l8 11c10 9 10 26 1 36-7 8-14 11-24 11-9 0-17-3-23-11-9-10-8-27 2-36Z" fill="#f1dcb0" stroke="#6c4a32" stroke-width="2.5"/><path d="M50 36c5 4 23 4 29 0" fill="none" stroke="#6c4a32" stroke-width="3"/><path d="M62 58c4-8 10-7 11 1-4-4-7 0-11 9-4-9-7-13-11-9 1-8 7-9 11-1Z" fill="#d7a667"/><path d="M59 77c2-8 6-10 10-8" fill="none" stroke="#d7a667" stroke-width="2.5" stroke-linecap="round"/>',
    "jar": '<path d="M47 49h34l-3 43c-1 4-4 6-8 6H58c-4 0-7-2-8-6l-3-43Z" fill="#f8f1df" stroke="#765238" stroke-width="2.5"/><path d="M44 37h40v13H44Z" fill="#c3976b" stroke="#765238" stroke-width="2.5"/><path d="M59 44c-4 2-5 4-5 5M69 44c4 2 5 4 5 5" fill="none" stroke="#fff7e2" stroke-width="2.5"/>',
    "egg": '<path d="M64 30c12 0 24 27 24 43 0 17-10 27-24 27S40 90 40 73c0-16 12-43 24-43Z" fill="#fff7df" stroke="#7a5a3a" stroke-width="2.5"/><path d="M51 63c3-8 6-13 10-16" fill="none" stroke="#e7c58c" stroke-width="3" stroke-linecap="round"/>',
    "leaf": '<path d="M35 79C32 48 56 33 88 37 87 70 67 91 35 79Z" fill="#88ac70" stroke="#3e653c" stroke-width="2.5"/><path d="M38 81c11-13 25-21 43-36M63 67c-1-7 1-12 4-17M56 72c-5 0-9-1-14-4" fill="none" stroke="#e2edbd" stroke-width="2.5" stroke-linecap="round"/>',
    "bottle": '<path d="M53 30h22v15l8 13v37c0 3-2 5-5 5H50c-3 0-5-2-5-5V58l8-13V30Z" fill="#c25943" stroke="#6d3b2f" stroke-width="2.5"/><path d="M50 64h28M45 76h38" stroke="#eb9b75" stroke-width="2"/><path d="M59 30h10" stroke="#fff0d0" stroke-width="3"/>',
    "dough": '<path d="M36 71c0-15 12-25 28-25s28 10 28 25c0 10-8 18-19 20l-10 2-10-2c-11-2-17-10-17-20Z" fill="#e5b77e" stroke="#765238" stroke-width="2.5"/><path d="M48 60c5-5 11-6 16-4M67 84c8-4 11-9 12-15" fill="none" stroke="#ffe3b1" stroke-width="3" stroke-linecap="round"/>',
    "pasta": '<path d="M38 42c17 10 29 10 48 0v45c-18 11-31 11-48 0V42Z" fill="#ecd58e" stroke="#765238" stroke-width="2.5"/><path d="M47 43v41M57 46v40M68 46v40M79 43v41M83 48v35" stroke="#c89b4d" stroke-width="2"/><path d="M38 63c16 8 31 8 48 0" fill="none" stroke="#f9e9b2" stroke-width="2.5"/>',
    "pizza": '<circle cx="64" cy="67" r="29" fill="#e9b956" stroke="#73452f" stroke-width="2.5"/><circle cx="64" cy="67" r="23" fill="#e38059"/><circle cx="64" cy="67" r="4" fill="#b64d3e"/><circle cx="54" cy="57" r="4" fill="#b64d3e"/><circle cx="76" cy="72" r="4" fill="#b64d3e"/><circle cx="66" cy="82" r="3" fill="#b64d3e"/><path d="M55 71l8-7M73 58l-3 7" stroke="#88a558" stroke-width="3" stroke-linecap="round"/>',
    "salad": '<path d="M29 66h70c-2 17-15 27-35 27S31 83 29 66Z" fill="#d7a55f" stroke="#6d4b30" stroke-width="2.5"/><path d="M37 64c5-15 16-23 27-23 12 0 23 8 28 23" fill="#8fb66d" stroke="#426542" stroke-width="2.5"/><circle cx="51" cy="57" r="5" fill="#df7355"/><circle cx="69" cy="51" r="4" fill="#df7355"/><circle cx="79" cy="58" r="5" fill="#f2cf67"/><path d="M47 79h35" stroke="#fff1c8" stroke-width="2" stroke-linecap="round"/>',
    "bowl": '<path d="M28 61h72c-2 20-16 31-36 31S30 81 28 61Z" fill="#e2b36f" stroke="#6d4b30" stroke-width="2.5"/><path d="M43 59c6-10 10-19 9-27M64 59c0-9 5-17 12-24M79 59c-2-8 0-15 5-21" fill="none" stroke="#fff1c3" stroke-width="3" stroke-linecap="round"/><path d="M43 76c14 7 28 7 42-1" fill="none" stroke="#bd7e3d" stroke-width="2.5"/>',
    "cake": '<path d="M39 56h50v31H39Z" fill="#e9a6b1" stroke="#70404a" stroke-width="2.5"/><path d="M33 51c5-13 57-13 62 0v10H33Z" fill="#fff1d8" stroke="#70404a" stroke-width="2.5"/><circle cx="64" cy="40" r="8" fill="#d76069" stroke="#70404a" stroke-width="2"/><path d="M47 67h34M47 76h34" stroke="#f8cdd0" stroke-width="3"/>',
    "pie": '<path d="M31 68c3-17 17-27 33-27s30 10 33 27v16H31V68Z" fill="#d99f5d" stroke="#6d472d" stroke-width="2.5"/><path d="M34 69c8-5 18-7 30-7s22 2 30 7" fill="none" stroke="#f6d89f" stroke-width="4"/><path d="M45 57l7 10M64 51v13M82 57l-7 10" stroke="#815332" stroke-width="2" stroke-linecap="round"/>',
    "gelato": '<path d="M45 66h38L64 96 45 66Z" fill="#d7ad76" stroke="#704b31" stroke-width="2.5"/><circle cx="52" cy="57" r="14" fill="#d79aa6"/><circle cx="76" cy="57" r="14" fill="#b7d6c6"/><circle cx="64" cy="45" r="15" fill="#f0d59d"/><path d="M53 49c4-5 9-7 14-7" fill="none" stroke="#fff8e6" stroke-width="3" stroke-linecap="round"/>',
    "tea": '<path d="M37 51h50v34c0 4-3 7-7 7H44c-4 0-7-3-7-7V51Z" fill="#e5edd2" stroke="#4e6040" stroke-width="2.5"/><path d="M42 52c14 8 30 8 44 0" fill="none" stroke="#759969" stroke-width="3"/><path d="M87 59h7c8 0 8 15 0 15h-7" fill="none" stroke="#4e6040" stroke-width="2.5"/><path d="M57 39c-8-9 4-12 0-17M72 39c-7-9 4-12 0-17" fill="none" stroke="#eaf1d8" stroke-width="2.5" stroke-linecap="round"/>',
    "cup": '<path d="M37 51h51v34c0 4-3 7-7 7H44c-4 0-7-3-7-7V51Z" fill="#f4dfc1" stroke="#6c4a34" stroke-width="2.5"/><path d="M42 52c14 8 30 8 41 0" fill="none" stroke="#8d5942" stroke-width="3"/><path d="M88 59h7c8 0 8 15 0 15h-7" fill="none" stroke="#6c4a34" stroke-width="2.5"/><path d="M55 38c-7-9 4-12 0-17M70 38c-7-9 4-12 0-17" fill="none" stroke="#fff2db" stroke-width="2.5" stroke-linecap="round"/>',
    "berry": '<circle cx="48" cy="69" r="15" fill="#b84e68" stroke="#5b3042" stroke-width="2.5"/><circle cx="75" cy="72" r="15" fill="#a94057" stroke="#5b3042" stroke-width="2.5"/><circle cx="63" cy="51" r="15" fill="#c35b73" stroke="#5b3042" stroke-width="2.5"/><path d="M63 36l-7-12 12 5 10-8-2 14" fill="#7e9b59" stroke="#425e36" stroke-width="2" stroke-linejoin="round"/>',
    "sushi": '<path d="M33 65c7-10 22-15 34-13l25 9c7 3 7 12 0 18-10 7-31 10-44 4-10-5-15-12-15-18Z" fill="#f2ebe0" stroke="#654431" stroke-width="2.5"/><path d="M29 57c15-10 48-8 63 3l-6 9c-17-7-38-7-53 1l-4-13Z" fill="#dc8967" stroke="#654431" stroke-width="2.5"/><path d="M48 62h18v10H48Z" fill="#fffdf2" stroke="#654431" stroke-width="1.5"/>',
    "plate": '<ellipse cx="64" cy="70" rx="38" ry="23" fill="#f1dfbe" stroke="#765238" stroke-width="2.5"/><path d="M37 61c8-13 22-19 34-17 10 2 18 7 23 17-12 8-43 10-57 0Z" fill="#d9a55b"/><circle cx="54" cy="56" r="6" fill="#8aab66"/><circle cx="72" cy="53" r="5" fill="#d8664f"/><path d="M59 68c8-4 15-4 23 0" fill="none" stroke="#f5d39a" stroke-width="2.5"/>',
    "bento": '<path d="M30 50h68v45H30Z" fill="#8c694b" stroke="#4e3829" stroke-width="2.5"/><path d="M37 57h54v31H37Z" fill="#f2d8b1"/><path d="M37 57h22v31H37Z" fill="#f7eee0"/><circle cx="71" cy="67" r="9" fill="#dc8b58"/><circle cx="71" cy="67" r="3" fill="#e7b660"/><path d="M64 78l7-4 7 4" fill="none" stroke="#6c9a63" stroke-width="3"/>',
}

TEMPLATE = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="{label}">
  <defs>
    <radialGradient id="paper" cx="32%" cy="24%" r="82%">
      <stop offset="0" stop-color="#fffaf0"/><stop offset=".72" stop-color="#f5e4c3"/><stop offset="1" stop-color="#d8b17d"/>
    </radialGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="2" flood-color="#51301c" flood-opacity=".3"/></filter>
  </defs>
  <circle cx="64" cy="64" r="55" fill="url(#paper)" stroke="#9a653e" stroke-width="2"/>
  <circle cx="64" cy="64" r="47" fill="#473328" opacity=".08"/>
  <g filter="url(#soft)"><circle cx="64" cy="63" r="42" fill="{color}" stroke="#704833" stroke-width="2.5"/>{shape}</g>
  <circle cx="64" cy="64" r="55" fill="none" stroke="#fff0c7" stroke-width="1" opacity=".7"/>
</svg>
'''

out = Path(__file__).resolve().parent.parent / "assets" / "handmade"
out.mkdir(parents=True, exist_ok=True)
for key, (color, shape, label) in ITEMS.items():
    (out / f"{key}.svg").write_text(TEMPLATE.format(color=color, shape=SHAPES[shape], label=label), encoding="utf-8")
print(f"wrote {len(ITEMS)} badges to {out}")
