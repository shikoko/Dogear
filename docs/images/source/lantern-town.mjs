// The made-up game and drawing app in the readme's pictures, as SVG. Nothing here is from a real app.

const each = (list, draw) => list.map(draw).join("");

const LIGHTS = `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2750"/><stop offset=".5" stop-color="#6b5184"/><stop offset=".85" stop-color="#d98a6a"/></linearGradient>
<linearGradient id="far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f5085"/><stop offset="1" stop-color="#7d5f88"/></linearGradient>
<linearGradient id="near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2f5a"/><stop offset="1" stop-color="#2f264b"/></linearGradient>
<linearGradient id="wall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9a877"/><stop offset="1" stop-color="#b58a72"/></linearGradient>
<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#57476d"/><stop offset="1" stop-color="#3b3052"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe2a0" stop-opacity=".95"/><stop offset=".25" stop-color="#ffbe55" stop-opacity=".5"/><stop offset="1" stop-color="#ffb84d" stop-opacity="0"/></radialGradient>
</defs>`;

const STARS = [[120, 90], [260, 180], [390, 70], [520, 210], [640, 60], [760, 130], [930, 60], [1060, 190], [1130, 80], [1470, 150], [1530, 230], [70, 260]];
const FAR_WINDOWS = [[52, 540], [122, 540], [212, 540], [1304, 480], [1384, 480], [1470, 480], [1384, 580]];

const SKY = `<rect width="1600" height="900" fill="url(#sky)"/>
${each(STARS, ([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.6 + (i % 3) * 0.7}" fill="#fff" opacity="${0.35 + (i % 4) * 0.12}"/>`)}
<circle cx="1290" cy="165" r="92" fill="#fbe6c4" opacity=".08"/><circle cx="1290" cy="165" r="50" fill="#fbe6c4"/><circle cx="1274" cy="152" r="9" fill="#ecd3a8"/><circle cx="1306" cy="182" r="6" fill="#ecd3a8"/>
<path d="M0 590L150 440 290 530 480 390 690 550 900 420 1090 550 1290 440 1600 580V900H0Z" fill="url(#far)"/>
<path d="M0 740V490H40L145 400 250 490H290V740ZM1260 740V430H1290L1395 330 1500 430H1560V740Z" fill="url(#near)"/>
${each(FAR_WINDOWS, ([x, y]) => `<rect x="${x}" y="${y}" width="34" height="46" rx="3" fill="#f7c36a"/><path d="M${x + 17} ${y}v46M${x} ${y + 23}h34" stroke="#3a2f5a" stroke-width="4"/>`)}
<path d="M330 740q-20-150 40-230 60 80 40 230ZM1130 740q-16-120 34-190 50 70 34 190Z" fill="#332a52"/>`;

const HOUSE = `<path d="M905 330V235H955V372Z" fill="#6a3a44"/><rect x="898" y="226" width="64" height="16" rx="3" fill="#7f4a50"/>
<rect x="600" y="400" width="420" height="340" fill="url(#wall)"/><rect x="600" y="400" width="420" height="24" fill="#7b5550" opacity=".55"/>
<path d="M600 700H1020V740H600Z" fill="#8a6562"/>${each([0, 1, 2, 3, 4, 5, 6], (i) => `<path d="M${640 + i * 60} 700V740" stroke="#75534f" stroke-width="3"/>`)}
<path d="M550 412L810 212 1070 412Z" fill="#7c3f45"/><path d="M810 212L1070 412H985L775 239Z" fill="#96504f"/><path d="M550 412H1070" stroke="#5d2f38" stroke-width="8" stroke-linecap="round"/>
<circle cx="810" cy="336" r="26" fill="#5d2f38"/><circle cx="810" cy="336" r="18" fill="#ffd98a"/>
<rect x="880" y="478" width="96" height="104" rx="5" fill="#6b4636"/><rect x="887" y="485" width="82" height="90" fill="#ffdc92"/><path d="M928 485V575M887 530H969" stroke="#6b4636" stroke-width="7"/><rect x="872" y="580" width="112" height="12" rx="3" fill="#8d5a40"/>
<path d="M712 740V545Q712 482 775 482T838 545V740Z" fill="#4b2f2c"/><path d="M724 740V548Q724 496 775 496T826 548V740Z" fill="#85503a"/><path d="M750 500V740M775 496V740M800 500V740" stroke="#6b3f2e" stroke-width="3"/><circle cx="808" cy="630" r="7" fill="#f3c86b"/>`;

const GROUND = `<rect y="738" width="1600" height="162" fill="url(#ground)"/><path d="M0 738H1600V750H0Z" fill="#6f5b85"/><path d="M712 750H838L1010 900H540Z" fill="#7a6489"/>
${each([[640, 810, 60], [800, 790, 46], [700, 860, 80], [880, 865, 60], [760, 828, 40]], ([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="9" rx="4" fill="#6b5679"/>`)}`;

const bench = (x) => `<g transform="translate(${x} 0)"><ellipse cx="96" cy="768" rx="112" ry="9" fill="#2c2340" opacity=".5"/>
<path d="M14 640V764M178 640V764" stroke="#7d4d2b" stroke-width="12" stroke-linecap="round"/><path d="M0 646H192V663H0ZM0 674H192V691H0Z" fill="#c98548"/><path d="M-8 706H200V724H-8Z" fill="#e0a05c"/><path d="M-8 724H200V730H-8Z" fill="#a96a37"/></g>`;

const lamp = (x, reach) => `<path d="M${x} 748V505" stroke="#231c36" stroke-width="12"/><path d="M${x - 24} 748h48" stroke="#231c36" stroke-width="12" stroke-linecap="round"/>
<path d="M${x - 26} 452L${x} 428 ${x + 26} 452Z" fill="#231c36"/><rect x="${x - 20}" y="452" width="40" height="54" rx="5" fill="#ffe6ae" stroke="#231c36" stroke-width="7"/><circle cx="${x}" cy="479" r="${reach}" fill="url(#glow)"/>`;

/** Someone with a lantern of their own. `step` goes on as they walk. */
function walker(x, facing, step) {
  const swing = Math.sin(step * Math.PI * 2);
  const up = Math.abs(swing) * -5;
  return `<g transform="translate(${x} 0) scale(${facing} 1)"><ellipse cx="0" cy="826" rx="50" ry="10" fill="#241c38" opacity=".55"/>
<path d="M${-13 + swing * 13} 822V790M${13 - swing * 13} 822V790" stroke="#2b2036" stroke-width="15" stroke-linecap="round"/>
<g transform="translate(0 ${up})"><path d="M-40 802L-27 700Q0 662 27 700L40 802Q0 816 -40 802Z" fill="#2f8a8f"/><path d="M2 676Q27 690 27 700L40 802Q26 808 10 810Z" fill="#24717a"/><path d="M-30 716Q0 734 30 714L28 698Q0 714 -28 698Z" fill="#e8636a"/>
<path d="M18 726L50 752" stroke="#2f8a8f" stroke-width="15" stroke-linecap="round"/><circle cx="54" cy="768" r="58" fill="url(#glow)" opacity=".7"/><rect x="45" y="756" width="19" height="25" rx="4" fill="#ffe6ae" stroke="#4b2f2c" stroke-width="4"/>
<circle cx="0" cy="662" r="32" fill="#f0c39c"/><circle cx="14" cy="663" r="3.6" fill="#3a2530"/><path d="M-34 668Q-38 620 0 620T33 652Q12 652 4 642Q-8 660 -22 660L-24 680Z" fill="#3a2530"/></g></g>`;
}

const RAIN = each(Array.from({ length: 150 }), (_, i) => `<path d="M${(i * 397) % 1640} ${(i * 211) % 900}l-9 42" stroke="#cfe0ff" stroke-width="3" opacity=".4"/>`);

/** The bag, with a description that's cut off, or whole. */
function bag(whole) {
  const words = whole ? ["A lantern that", "burns without", "oil"] : ["A lantern that burns withou"];
  const things = [["#e59a6c", 0], ["#2f8a8f", 1], ["#f7c36a", 2], ["#e8636a", 6], ["#b396f8", 8]];
  const at = (i) => [440 + (i % 5) * 88, 270 + Math.floor(i / 5) * 88];
  return `<rect x="400" y="150" width="800" height="430" rx="18" fill="#1a1629" opacity=".96"/><svg x="400" y="150" width="${whole ? 800 : 786}" height="430"><g transform="translate(-400 -150)">
<text x="440" y="222" fill="#fff" font-size="38" font-weight="600" font-family="Google Sans Variable">Bag</text>${each(Array.from({ length: 15 }), (_, i) => `<rect x="${at(i)[0]}" y="${at(i)[1]}" width="76" height="76" rx="10" fill="#352c52"${i === 2 ? ' stroke="#ffd98a" stroke-width="5"' : ""}/>`)}
${each(things, ([fill, i]) => `<circle cx="${at(i)[0] + 38}" cy="${at(i)[1] + 38}" r="20" fill="${fill}"/>`)}<text x="905" y="300" fill="#ffd98a" font-size="30" font-weight="600" font-family="Google Sans Variable">Old lantern</text>${each(words, (line, i) => `<text x="905" y="${348 + i * 38}" fill="#e8dff5" font-size="28" font-family="Google Sans Variable">${line}</text>`)}</g></svg>`;
}

const HEARTS = each([0, 1, 2, 3], (i) => `<path d="M${1424 + i * 40} 66l-14-14a8.5 8.5 0 0 1 14-9 8.5 8.5 0 0 1 14 9Z" fill="${i < 3 ? "#ff6b7a" : "#1a1629"}" opacity="${i < 3 ? 1 : 0.6}"/>`);

/** Lantern Town at dusk, 1600 x 900. `benchAt` is null for no bench. */
export function town({ x = 960, facing = -1, step = 0, benchAt = 680, lampAt = 500, reach = 240, raining = false, open = "" } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900" style="display:block">${LIGHTS}${SKY}${HOUSE}${GROUND}${benchAt === null ? "" : bench(benchAt)}${lamp(lampAt, reach)}${walker(x, facing, step)}${raining ? RAIN : ""}${open ? bag(open === "whole") : ""}${HEARTS}</svg>`;
}

/** Paintbox, a drawing app. The layer list has jumped down, or stays where it was. */
export function paintbox({ jumped = false } = {}) {
  const row = (i) => 150 + i * 76 + (jumped && i > 0 ? 250 : 0);
  const tools = each([0, 1, 2, 3, 4, 5], (i) => `<rect x="26" y="${104 + i * 62}" width="42" height="42" rx="10" fill="${i === 2 ? "#5b6ee1" : "#d3d7df"}"/>`);
  const layers = each(["Hills", "Sun", "Sky", "Paper"], (name, i) => `<rect x="1300" y="${row(i)}" width="272" height="64" rx="10" fill="${i === 0 ? "#dfe4ff" : "#f2f4f8"}"/><rect x="1312" y="${row(i) + 11}" width="58" height="42" rx="5" fill="${["#3d7ea6", "#f2a65a", "#dcebf5", "#fff"][i]}"/><text x="1386" y="${row(i) + 41}" fill="#39404f" font-size="25" font-family="Google Sans Variable">${name}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900" style="display:block"><rect width="1600" height="900" fill="#e4e7ec"/><rect width="1600" height="70" fill="#fff"/><text x="30" y="46" fill="#39404f" font-size="28" font-weight="600" font-family="Google Sans Variable">Paintbox</text><rect y="70" width="94" height="830" fill="#f7f8fa"/>${tools}
<rect x="200" y="130" width="980" height="690" fill="#dcebf5"/><circle cx="560" cy="420" r="170" fill="#f2a65a"/><path d="M200 700Q520 360 900 690L1180 820H200Z" fill="#3d7ea6"/><path d="M560 820Q900 420 1180 640V820Z" fill="#275d7c"/>
<rect x="1280" y="70" width="320" height="830" fill="#fff"/><text x="1300" y="124" fill="#7b8394" font-size="24" font-family="Google Sans Variable">Layers</text>${layers}</svg>`;
}
