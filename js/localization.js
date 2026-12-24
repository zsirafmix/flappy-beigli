// Localization: loads locales/<lang>.json when served over HTTP,
// falls back to the embedded dictionaries (file://, offline, fetch failure).
// Leaderboard texts (embedded fallback; same keys in locales/*.json).
const LB_TEXT = {
  hu: {
    localLeaderboard: "Helyi ranglista (ezen az eszközön)",
    publicLeaderboard: "Nyilvános ranglista",
    playerName: "Neved a ranglistára",
    namePlaceholder: "Pl. BejgliBajnok",
    submitScore: "Eredmény beküldése",
    submitting: "Beküldés…",
    submitted: "Felkerültél a ranglistára! Helyezésed: #{rank} 🏆",
    submitQueued: "Most nem sikerült elküldeni – elmentettük, később automatikusan újrapróbáljuk. 📥",
    submitComingSoon: "A nyilvános ranglista hamarosan indul – az eredményedet elmentettük, és induláskor felkerül. 📥",
    submitDuplicate: "Ez az eredmény már felkerült a ranglistára. ✅",
    submitRejected: "Ezt a nevet/eredményt a szerver nem fogadta el. Próbálj másik nevet!",
    enterName: "Írd be a neved a beküldéshez! ✏️",
    autoSubmit: "Eredmény automatikus beküldése",
    lbComingSoon: "🏆 A nyilvános ranglista hamarosan indul! Addig a helyi eredményeid látszanak lent.",
    lbLoading: "Ranglista betöltése… ⏳",
    lbError: "Nem sikerült betölteni a ranglistát. Ellenőrizd a netet, és próbáld újra! 📡",
    lbEmpty: "Még senki nincs a ranglistán – legyél te az első! 🐍",
    lbRefresh: "Frissítés",
    lbAllModes: "Minden mód",
    lbYourRank: "A helyezésed: #{rank}",
    lbTop: "Élmezőny",
    lbDate: "Dátum",
    lbQueued: "Beküldésre vár: {count} eredmény",
  },
  en: {
    localLeaderboard: "Local leaderboard (this device)",
    publicLeaderboard: "Public leaderboard",
    playerName: "Your name for the leaderboard",
    namePlaceholder: "E.g. BeigliChampion",
    submitScore: "Submit result",
    submitting: "Submitting…",
    submitted: "You are on the leaderboard! Your rank: #{rank} 🏆",
    submitQueued: "Could not send right now – saved, we will retry automatically. 📥",
    submitComingSoon: "The public leaderboard launches soon – your result is saved and will be posted then. 📥",
    submitDuplicate: "This result is already on the leaderboard. ✅",
    submitRejected: "The server did not accept this name/result. Try another name!",
    enterName: "Enter your name to submit! ✏️",
    autoSubmit: "Submit results automatically",
    lbComingSoon: "🏆 The public leaderboard launches soon! Your local results are shown below meanwhile.",
    lbLoading: "Loading leaderboard… ⏳",
    lbError: "Could not load the leaderboard. Check your connection and try again! 📡",
    lbEmpty: "Nobody on the leaderboard yet – be the first! 🐍",
    lbRefresh: "Refresh",
    lbAllModes: "All modes",
    lbYourRank: "Your rank: #{rank}",
    lbTop: "Top players",
    lbDate: "Date",
    lbQueued: "Waiting to submit: {count} result(s)",
  },
};
const FALLBACK = {
  hu: {
    title: 'FLAPPY BEIGLI', slogan: 'Egyél többet, repülj rosszabbul!',
    start: 'Játék indítása', best: 'Legjobb eredmény', characters: 'Karakterválasztás',
    rules: 'Játékszabályok', settings: 'Beállítások', leaderboard: 'Ranglista', ...LB_TEXT.hu,
    fullscreen: 'Teljes képernyő', back: 'Vissza', mode: 'Játékmód',
    mode_classic: 'Klasszikus', mode_feast: 'Karácsonyi lakoma', mode_chaos: 'Káosz',
    mode_practice: 'Gyakorlás', mode_daily: 'Napi kihívás',
    score: 'Pont', record: 'Rekord', beigli: 'Bejgli', mass: 'Testtömeg',
    distance: 'Távolság', rank: 'Rang', pause: 'Szünet', resume: 'Folytatás',
    gameOver: 'Vége a lakomának!', finalScore: 'Végső pontszám', newRecord: 'ÚJ REKORD!',
    restart: 'Újrajátszás', share: 'Eredmény megosztása', menu: 'Főmenü',
    copied: 'Vágólapra másolva!', tapToStart: 'Kattints, nyomj szóközt vagy érintsd meg!',
    music: 'Zene', sfx: 'Hangeffektek', language: 'Nyelv',
    locked: 'Zárolva', selected: 'Kiválasztva', unlockAt: 'Feloldás',
    char_classic: 'Klasszikus Sikló', char_crimson: 'Piros Puttonyos',
    char_frost: 'Jégcsap Jancsi', char_royal: 'Bejglikirály',
    rank0: 'Bejglikukac', rank1: 'Mákos sikló', rank2: 'Diós anakonda',
    rank3: 'Karácsonyi óriáskígyó', rank4: 'Repülő hurka', rank5: 'Bejglizilla',
    rank6: 'Gravitációs katasztrófa', rank7: 'Bejglifekete lyuk',
    rankUp: 'Új rang', power_light: 'Könnyített repülés', power_invincible: 'Sérthetetlenség',
    power_tumble: 'Bukdácsolás!', lives: 'Életek', lifeLost: 'Elvesztettél egy életet! Maradt:', livesLost: 'Elvesztett életek', power_burp: 'Böfögés-rakéta!', power_slim: 'Emésztés beindult',
    food_walnut: 'Diós bejgli', food_poppy: 'Mákos bejgli', food_chestnut: 'Gesztenyés bejgli',
    food_roll: 'Egész rúd bejgli', food_golden: 'Aranybejgli', food_burnt: 'Odaégett bejgli',
    food_soda: 'Szódavíz', food_tea: 'Emésztést segítő tea', food_star: 'Karácsonyi csillag',
    rulesText: 'Kattintás / szóköz / felfelé nyíl / érintés: szárnycsapás. Minden bejgli hizlal: hosszabb, vastagabb és ügyetlenebb leszel. A diós +5%, a mákos +8%, a gesztenyés +12%, az egész rúd +25% testtömeg. Az aranybejgli könnyít, a csillag sérthetetlenné tesz, a szódavíz böfögés-rakétát ad, a tea fogyaszt, az odaégett bukdácsolást okoz. Kerüld az akadályokat és a földet! 5 életed van (❤️): ütközéskor egyet veszítesz, és rövid sérthetetlenséggel repülsz tovább — csak az ötödik ütközés vet véget a lakomának.',
    stats: 'Statisztika', games: 'Játékok', totalBeigli: 'Összes bejgli',
    maxMass: 'Legnagyobb tömeg', longest: 'Leghosszabb táv', achievements: 'Eredmények',
    ach_first_bite: 'Első falat', ach_snack25: '25 bejgli összesen', ach_feast100: '100 bejgli összesen',
    ach_score300: '300 pont', ach_score1000: '1000 pont', ach_heavy8: '8 kg-os kígyó',
    ach_far1000: '1000 m egy játékban', ach_games20: '20 játék',
    noScores: 'Még nincs eredmény – játssz egyet!', dailyDone: 'Mai napi kihívás teljesítve',
    shareText: 'Flappy Beigli: {score} pont, {beigli} bejgli, {mass} kg! Egyél többet, repülj rosszabbul!',
    defeat: ['A bejgli győzött!', 'A gravitáció nem ismer ünnepeket.', 'Nagymama büszke lenne rád!',
      'Túl sok mák, túl kevés szárny.', 'Ez már nem repülés, hanem zuhanás.', 'A kígyó megtelt.',
      'Még egy szelet belefért volna...', 'Súlyos karácsonyi következmények.',
      'Felszállási engedély megtagadva.', 'A bejgli erősebb volt.'],
  },
  en: {
    title: 'FLAPPY BEIGLI', slogan: 'Eat more. Fly worse.',
    start: 'Start game', best: 'Best score', characters: 'Choose character',
    rules: 'How to play', settings: 'Settings', leaderboard: 'Leaderboard', ...LB_TEXT.en,
    fullscreen: 'Fullscreen', back: 'Back', mode: 'Game mode',
    mode_classic: 'Classic', mode_feast: 'Christmas Feast', mode_chaos: 'Chaos',
    mode_practice: 'Practice', mode_daily: 'Daily Challenge',
    score: 'Score', record: 'Record', beigli: 'Beigli', mass: 'Body mass',
    distance: 'Distance', rank: 'Rank', pause: 'Pause', resume: 'Resume',
    gameOver: 'The feast is over!', finalScore: 'Final score', newRecord: 'NEW RECORD!',
    restart: 'Play again', share: 'Share result', menu: 'Main menu',
    copied: 'Copied to clipboard!', tapToStart: 'Click, press space or tap!',
    music: 'Music', sfx: 'Sound effects', language: 'Language',
    locked: 'Locked', selected: 'Selected', unlockAt: 'Unlock',
    char_classic: 'Classic Slider', char_crimson: 'Crimson Claus',
    char_frost: 'Frosty Jancsi', char_royal: 'Beigli King',
    rank0: 'Beigli Worm', rank1: 'Poppy Slider', rank2: 'Walnut Anaconda',
    rank3: 'Christmas Giant Snake', rank4: 'Flying Sausage', rank5: 'Beiglizilla',
    rank6: 'Gravity Disaster', rank7: 'Beigli Black Hole',
    rankUp: 'New rank', power_light: 'Light flight', power_invincible: 'Invincible',
    power_tumble: 'Tumbling!', lives: 'Lives', lifeLost: 'You lost a life! Left:', livesLost: 'Lives lost', power_burp: 'Burp rocket!', power_slim: 'Digestion engaged',
    food_walnut: 'Walnut beigli', food_poppy: 'Poppy beigli', food_chestnut: 'Chestnut beigli',
    food_roll: 'Whole beigli roll', food_golden: 'Golden beigli', food_burnt: 'Burnt beigli',
    food_soda: 'Soda water', food_tea: 'Digestive tea', food_star: 'Christmas star',
    rulesText: 'Click / space / ArrowUp / tap: flap. Every beigli fattens you: longer, thicker, clumsier. Walnut +5%, poppy +8%, chestnut +12%, whole roll +25% body mass. Golden beigli lightens you, the star makes you invincible, soda gives a burp rocket, tea slims you, burnt beigli makes you tumble. Avoid obstacles and the ground! You have 5 lives (❤️): a hit costs one heart and you fly on briefly invincible — only the fifth hit ends the feast.',
    stats: 'Statistics', games: 'Games', totalBeigli: 'Total beigli',
    maxMass: 'Max mass', longest: 'Longest run', achievements: 'Achievements',
    ach_first_bite: 'First bite', ach_snack25: '25 beigli total', ach_feast100: '100 beigli total',
    ach_score300: '300 points', ach_score1000: '1000 points', ach_heavy8: '8 kg snake',
    ach_far1000: '1000 m in one run', ach_games20: '20 games',
    noScores: 'No scores yet – play a game!', dailyDone: "Today's daily challenge done",
    shareText: 'Flappy Beigli: {score} points, {beigli} beigli, {mass} kg! Eat more. Fly worse.',
    defeat: ['The beigli won!', 'Gravity does not celebrate holidays.', 'Grandma would be proud!',
      'Too much poppy, too little wing.', 'This is not flying, this is falling.', 'The snake is full.',
      'One more slice would have fit...', 'Heavy Christmas consequences.',
      'Takeoff permission denied.', 'The beigli was stronger.'],
  },
};

export class Localization {
  constructor(lang = 'hu') {
    this.lang = FALLBACK[lang] ? lang : 'hu';
    this.dict = { ...FALLBACK[this.lang] };
  }
  async load(lang) {
    this.lang = FALLBACK[lang] ? lang : 'hu';
    this.dict = { ...FALLBACK[this.lang] };
    try {
      const res = await fetch(`locales/${this.lang}.json`, { cache: 'no-cache' });
      if (res.ok) Object.assign(this.dict, await res.json());
    } catch { /* embedded fallback stays active */ }
    document.documentElement.lang = this.lang;
    return this.lang;
  }
  t(key, vars = {}) {
    let s = this.dict[key] ?? FALLBACK.hu[key] ?? key;
    if (typeof s !== 'string') return s;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }
  defeatMessage(rng = Math.random) {
    const list = this.dict.defeat || FALLBACK.hu.defeat;
    return list[Math.floor(rng() * list.length)];
  }
}
