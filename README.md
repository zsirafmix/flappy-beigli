# 🥐🐍 FLAPPY BEIGLI

**Egyél többet, repülj rosszabbul! — Eat more. Fly worse.**

Humoros 2D böngészős játék: a Flappy Bird esetlen repülése találkozik a Snake
növekedésével, karácsonyi környezetben. Egy falánk, mikulássapkás kígyót
irányítasz egyetlen gombbal. Minden bejgli hizlal: hosszabb, vastagabb,
nehezebb és ügyetlenebb leszel — a szárnycsapás ereje a tömeggel fordítottan
arányos, így a falánkság és a repülőképesség állandó konfliktusban áll.

## Irányítás / Controls

| Művelet | Bevitel |
|---|---|
| Szárnycsapás | Egérkattintás, érintés, `Szóköz`, `↑` |
| Szünet | `P`, `Esc` vagy a ⏸ gomb |
| Indítás / újrajátszás | `Enter` / `Szóköz` a menüben |

A gomb nyomva tartása **nem** repít: minden megnyomás egyetlen impulzust ad.
Mobilon a játékterületen nincs görgetés, nagyítás vagy szövegkijelölés.

### Mobil / reszponzív működés

- A játék **teljes képernyőt** tölt ki minden tájolásban (`100dvh`, `100vh`
  tartalékkal) — álló telefonon nincs levágott 16:9-es sáv.
- A logikai világ mérete a képarányhoz igazodik (`setWorldSize` a
  `js/config.js`-ben): fekvőben a hangolt 960×540 arány marad, álló
  telefonon keskenyebb, magasabb világ jön létre (pl. 390×844-es telefonon
  kb. 370×800), így semmi nem nyúlik meg.
- A gravitáció és a szárnycsapás-impulzus a világ magasságával együtt
  skálázódik (azonos időzítés, nagyobb emelkedés), a gördülési sebesség és
  az akadálytávolság a szélességgel arányosan csökken, a rés pedig tágul —
  így állóban is ugyanannyi reakcióidő marad, nem lesz lehetetlenül gyors.
- Forgatáskor/átméretezéskor minden élő elem arányosan áthelyeződik,
  tájolásváltáskor a játék szünetel.
- HUD és menük safe-area (notch) tudatosak, a gombok legalább 44 px
  magasak, a szünet gomb 48×48 px; érintésre bárhol csap a kígyó,
  nincs pull-to-refresh, nagyítás vagy kijelölés.

## Játékmenet

- **Bejglik:** diós (+5% tömeg, 10 pont), mákos (+8%, 15), gesztenyés (+12%, 25),
  egész rúd (+25%, 50), aranybejgli (100 pont, 5 mp könnyített repülés),
  odaégett (30 pont, bukdácsolás), szódavíz (böfögés-rakéta),
  emésztést segítő tea (fogyás), karácsonyi csillag (50 pont, 5 mp sérthetetlenség).
  A tömegnövekedés az induló testtömeghez viszonyított. Akadály átrepülése +5 pont.
  A kígyónak **5 élete** van (❤️ a HUD-on): akadállyal vagy földdel ütközve
  egyet veszít, sérthetetlenséggel és határozott visszapattanással repül tovább;
  földet érés után amíg újra levegőbe nem kerül, nem veszíthet másik életet a
  földön, és egy akadály átrepülése is legfeljebb egy életbe kerülhet;
  csak az ötödik ütközés ér véget játékkal. Állítható: `CONFIG.lives` a `js/config.js`-ben.
- **Fizika:** Verlet-integráció + távolságkényszerek: a test hullámzik, késleltetve
  követ, emelkedéskor nyúlik, zuhanáskor torlódik, ütközéskor összegabalyodik.
  Minimális szárnycsapás-impulzus tartja játszhatónak a játékot nagy tömegnél is.
- **Akadályok:** karácsonyfa, díszgömb, ajándékdoboz, mézeskalács, sodrófa,
  cukorpálca, hóember, kémény, jégcsap, óriás bejglirúd. A rés mérete a kígyó
  aktuális átmérőjéhez igazodik, a résközéppont elmozdulása a megtehető
  emelkedéshez korlátozott — teljesíthetetlen pálya nem generálódik.
  A bejglik néha kockázatos, rés széli útvonalon jelennek meg.
- **Rangok:** Bejglikukac → Mákos sikló → Diós anakonda → Karácsonyi óriáskígyó →
  Repülő hurka → Bejglizilla → Gravitációs katasztrófa → Bejglifekete lyuk.
- **Módok:** Klasszikus, Karácsonyi lakoma (több bejgli, gyorsabb hízás),
  Káosz (véletlen gravitáció-változások, több különleges tárgy),
  Gyakorlás (könnyített fizika, tágabb rések),
  Napi kihívás (dátum-seedelt pálya, minden játékosnak ugyanaz aznap, szerver nélkül).
- **Karakterek:** 4 kígyó (klasszikus, piros puttonyos, jégcsap, bejglikirály),
  feloldás életút-statisztikák alapján.
- **Mentés:** LocalStorage — rekord, játékok száma, összes bejgli, legnagyobb
  tömeg, leghosszabb táv, feloldott karakterek, 8 eredmény, nyelv- és
  hangbeállítás, napi kihívás eredményei, helyi top-10 ranglista,
  játékosnév és beküldésre váró eredmények.
- **Hang:** Web Audio API-val szintetizált szárnycsapás, harapás, rágás, böfögés,
  csuklás, puffanás, pont-/rang-/rekordhang és saját karácsonyi hangulatú
  zenehurok. Zene és hangeffektek külön kapcsolhatók; az első interakció után indul.
- **Grafika (3D):** saját, könyvtár nélküli **WebGL1 renderer**
  (`js/gl3d.js` + `js/models3d.js`) — nincs Three.js, nincs CDN. A játékmenet
  és az ütközés továbbra is a 2D síkban történik, a megjelenítés valódi 3D:
  - *Kamera*: enyhén döntött, filmszerű oldalnézet perspektív mélységgel,
    lágy követéssel/bólogatással és sebességre/böfögésre reagáló FOV-val;
    álló telefonon a képkivágás alkalmazkodik, nem nyúlik.
  - *Világ*: gradiens égbolt, csillagok, animált sarki fény, kráteres hold,
    havas hegyvonulatok, fenyves, világító ablakos falu fényfüzérekkel,
    kéményfüsttel és utcai lámpákkal, csillámló hótalaj, előtér-hóbuckák és
    fenyőágak a mélységért, térfogati 3D hóesés, köd, holdfény + meleg
    falufény világítás.
  - *Kígyó*: a Verlet-pontokból képkockánként épülő sima csőtest
    pocakdomborulattal és has-sávokkal; 3D fej csillogó szemekkel,
    pislogással, szemöldökkel, nyelvöltéssel, hangulatokkal (tele/dizzy X-szem/
    kétségbeesett); réteges tollszárnyak (nehéz kígyónál gyorsabban csapnak),
    késleltetett bojttal lengő Mikulás-sapka, lengő sál / fülvédő / csillogó
    korona karakterenként, talajárnyék, sérthetetlenség-fény.
  - *Akadályok és ételek*: mind a 10 akadálytípus és mind a 9 étel/tárgy
    low-poly 3D modell, a hitboxot őszintén követő sziluettel (karácsonyfa
    díszekkel, csillogó gömb, masnis ajándék, mézeskalácsember, sodrófa,
    csíkos cukorpálca, sálas hóember, téglás kémény parázsló nyílással,
    áttetsző jégcsapok, spirálos óriás bejgli; spirál-textúrás bejgliszeletek,
    buborékos szódásüveg, gőzölgő tea, világító arany bejgli és csillag).
    A textúrák (beigli-spirál, tégla, fa, csíkok, ajándékpapír) futásidőben,
    canvasból generálódnak — külső asset továbbra sincs.
  - *Effektek*: 3D részecskék (morzsák, szívek, konfetti, hórobbanás,
    lehelet/izzadság), füst/gőz, fényudvar-sprite-ok; a lebegő pontszámok és
    a HUD éles DOM/2D rétegen maradnak.
  - *Olvashatóság (v1.6.1, világosítva v1.8.0)*: alkonyi kékeszöld ég és
    köd — világosabb a korábbi mélykék éjszakánál, hogy a zöld kígyó
    (élénkebb zöld test, halvány has, meleg rim-fény) ne olvadjon bele a
    háttérbe, de messze a régi fehérre égett változattól: visszafogott
    világítás lágy tónuskorláttal, kevesebb és halványabb hópehely (csak
    a játéksík mögött), kisebb fényudvarok, álló telefonon alacsonyabbra
    tett előtér-hóbuckák és feljebb emelt fenyőágak.
  - *Tartalék (fallback)*: ha a WebGL nem elérhető vagy a kontextus elvész,
    a játék automatikusan a korábbi részletes Canvas 2D grafikára vált
    (`js/art.js`, `js/background.js`) — soha nem lesz üres képernyő.
    Kikapcsolható: `CONFIG.graphics3d.enabled = false` a `js/config.js`-ben.
    A shaderekben a vertex/fragment közt megosztott uniformok és varyingok
    azonos (mediump) precizitással vannak deklarálva — enélkül a szigorú
    ANGLE/SwiftShader nem linkeli a teljes világítás-shadert —, a
    fényudvar-sprite-ok pedig a textúra alfáját is figyelembe veszik,
    így nem jelennek meg fehér négyzetként. Ha a teljes shader egy
    eszközön mégis elhasalna, egyszerűsített tartalék shader tartja
    életben a 3D-t (`?debug3d=1` diagnosztika mutatja).
- **Szív-életgyűjtés (v1.8.0):** menet közben időnként piros szív (❤️)
  jelenik meg (első kb. 18 mp után, utána 26–42 mp-enként; sérülten
  szinte mindig, tele élettel 35% eséllyel). Felszedve +1 élet, legfeljebb
  5 (`CONFIG.lives.max`); ha már 5 életed van, +10 pontot ad. Hangolás:
  `CONFIG.heartPickup` a `js/config.js`-ben.
- **Ranglista panel (v1.8.0):** a fejléc és a nagy ✖ bezárógomb mindig
  látszik, csak a lista görög (érintéssel is); bezárás ✖ gombbal, a sötét
  háttérre koppintva vagy Esc-cel.
- **PWA:** manifest + ikonok (192/512) + verziózott cache-ű service worker,
  relatív útvonalakkal; első betöltés után offline is működik.
- **Teljesítmény:** fix időlépésű (120 Hz) fizika, képfrissítéstől független
  sebesség, részecske-pool adaptív darabszámmal, képernyőn kívüli objektumok
  eldobása, DPR-támogatás, automatikus szünet háttérbe kerüléskor,
  álló/fekvő tájolás, mobilon is olvasható HUD. A 3D renderer egyesített
  (merged) statikus geometriát, újrahasznosított buffereket és
  objektum-poolokat használ; a DPR legfeljebb 2 (`CONFIG.graphics3d`),
  lassú képkockáknál az adaptív minőség csökkenti a felbontásarányt, a
  hó/részecske-darabszámot és kikapcsolja a sarki fényt/fényeffekteket.

## Projektstruktúra

```text
flappy-beigli/
├── index.html
├── README.md
├── LICENSE
├── .nojekyll
├── manifest.json
├── service-worker.js
├── css/style.css
├── js/
│   ├── main.js          # belépési pont, input, SW-regisztráció
│   ├── game.js          # játékciklus, spawn, ütközés, effektek, háttér
│   ├── config.js        # minden hangolható paraméter, ételek, karakterek, rangok
│   ├── physics.js       # Verlet-pontok, kényszerek, seedelt RNG
│   ├── snake.js         # kígyó fizika + rajzolás
│   ├── obstacles.js     # akadálypárok, fair-gap generálás, rajzolás
│   ├── food.js          # bejglik/tárgyak, súlyozott spawn, rajzolás
│   ├── gl3d.js          # saját WebGL1 3D renderer (kamera, shaderek, jelenet)
│   ├── models3d.js      # 3D geometria, modellek, canvas-textúrák
│   ├── art.js           # 2D tartalék grafika palettája/sprite-jai
│   ├── background.js    # 2D tartalék háttér
│   ├── particles.js     # poolozott részecskék, lebegő pontszám
│   ├── audio.js         # Web Audio szintézis + zene
│   ├── storage.js       # LocalStorage
│   ├── ui.js            # DOM menük, HUD, panelek
│   ├── leaderboard.js   # nyilvános ranglista kliens (sorban állás offline is)
│   └── localization.js  # HU/EN, JSON-betöltés beágyazott tartalékkal
├── locales/hu.json, en.json
└── assets/icons/, images/, audio/   # hangfájl nincs: minden szintetizált
```

Nincs build, nincs npm, nincs CDN. Minden útvonal relatív. A nyilvános
ranglista háttere Supabase (lásd lent).

## Nyilvános ranglista (mindenki eredménye)

A menü **🏆 Ranglista** gombja a nyilvános top 100-at mutatja (név, pont,
bejgli, kg, méter, mód, dátum; módfilterrel, saját eredmény ⭐ jelöléssel),
alatta a helyi top-10 és a statisztika. Játék végén név megadásával
egyetlen koppintással beküldhető az eredmény; a név megjegyződik, a
Beállításokban automatikus beküldés is kapcsolható.

A GitHub Pages statikus, ezért a ranglista háttere **Supabase** (ingyenes
csomag, EU Frankfurt régió): a `public.scores` tábla tárolja az
eredményeket, a játék a PostgREST API-n keresztül ír/olvas
(`js/config.js` → `leaderboard.supabaseUrl` + `publishableKey`).

- A **publishable key nyilvános** (szándékosan kerül a kliensbe): csak
  annyit enged, amennyit a Row Level Security szabályok — névtelen
  (anon) felhasználó **csak olvashat és beszúrhat** (`SELECT` + `INSERT`),
  módosítani/törölni nem tud.
- Adatbázis-ellenőrzések: név 1–20 karakter, mód az 5 játékmód egyike,
  `score <= beigli*130 + meters + 1000`, `meters <= duration*15 + 100`,
  futásonként (`run_id`) egyetlen bejegyzés. A kliens ugyanezeket
  előre ellenőrzi, plusz név-tisztítást és káromkodás-szűrőt futtat.
- Offline / hálózati hiba esetén a beküldés helyben sorba áll, és
  netre kerüléskor automatikusan felmegy; ranglistahiba soha nem töri
  el a játékmenetet. Kikapcsolt ranglistánál (`enabled: false`) csak a
  helyi lista látszik.
- **Moderálás**: Supabase dashboard → Table Editor → `scores` tábla,
  ott bármely bejegyzés törölhető (a dashboard belépés a tulajdonosé).
- ⚠️ Ingyenes csomag: ha a projekt kb. **7 napig semmilyen aktivitást**
  nem kap, a Supabase szüneteltetheti (pause). Ilyenkor a ranglista
  átmenetileg nem tölt be / a beküldések sorba állnak; a dashboardon
  egy kattintással visszaállítható (Restore), az adatok megmaradnak.
- Őszinte korlát: a pontszámot a böngésző küldi, ezért az elszánt
  csalás elvileg lehetséges — az adatbázis-ellenőrzések a nyilvánvalókat
  szűrik, a többit dashboardról lehet törölni.

## Helyi futtatás

ES-modulok miatt HTTP-kiszolgálás ajánlott (a `file://` alatt a modulok és a
service worker nem töltődnek be minden böngészőben):

```bash
cd flappy-beigli
python3 -m http.server 8000
# nyisd meg: http://localhost:8000/
```

## GitHub Pages aktiválás

1. Hozz létre egy `flappy-beigli` nevű repositoryt, és töltsd fel a projekt
   tartalmát a `main` ág gyökerébe.
2. A repo **Settings → Pages** oldalán: *Source: Deploy from a branch*,
   *Branch: main / (root)*.
3. Pár perc múlva a játék elérhető: `https://<felhasználónév>.github.io/flappy-beigli/`
4. Nincs szükség buildre vagy GitHub Actionsre; a relatív útvonalak és a
   `.nojekyll` miatt projektalkönyvtárból is hibátlanul működik.

## Fizikai paraméterek módosítása

Minden érték a `js/config.js`-ben van: `physics.gravity`, `flapImpulse`,
`minFlapImpulse` (a játszhatósági padló), `segments`, `segmentLength`,
`constraintIterations`, hullámparaméterek, valamint `difficulty.*`
(sebesség, akadálytávolság, résméret) és a módonkénti szorzók (`modes`).

## Új bejglitípus hozzáadása

1. Adj hozzá bejegyzést a `config.js` `FOODS` táblájához (pont, `massPct`,
   súly, sugár, színek, opcionális `effect`).
2. Rajzold meg a `food.js` `FoodItem.draw()` metódusában (az alapértelmezett
   bejgli-rajz új típusra is működik).
3. Adj nevet a `locales/hu.json` és `en.json` fájlokban (`food_<id>` kulcs),
   és a `localization.js` beágyazott tartalékába is.
4. Ha új effektet vezetsz be, kezeld a `game.js` `eat()` metódusában.

## Új karakter hozzáadása

Adj bejegyzést a `config.js` `CHARACTERS` listájához (test-/has-szín,
kiegészítő: `santa`/`scarf`/`earmuffs`/`crown`, feloldási feltétel
életút-statisztikára), és nevet a locale fájlokba (`char_<id>`).
Új kiegészítőhöz a `snake.js` `drawAccessory()` metódusát bővítsd.

## Nyelvi fájlok bővítése

Másold a `locales/hu.json`-t `locales/<kód>.json` néven, fordítsd le az
értékeket, majd vedd fel a nyelvet a `localization.js` `FALLBACK`
szótárába és a beállítások nyelvlistájába (`ui.js`). A játék a JSON-t
futásidőben tölti be; ha nem elérhető, a beágyazott szótár lép életbe.

## Tesztelés — ténylegesen elvégzett ellenőrzések

A fejlesztés során automatizáltan ellenőrizve (lásd a fejlesztői jelentést):

- ✅ Minden JS-modul szintaxis-ellenőrzése (`node --check`, modul módban).
- ✅ JSON-fájlok érvényessége (manifest + locale fájlok).
- ✅ Helyi HTTP-kiszolgálás és minden hivatkozott relatív erőforrás elérhetősége.
- ✅ Service worker cache-listájának egyeztetése a valós fájlokkal.
- ✅ Fej nélküli szimulációs próba Node-ban: a kígyófizika, tömegnövekedés,
  impulzus-csökkenés és a napi seed determinizmusa.
- ✅ 3D: minden akadály/étel/környezet-modell geometriája véges és indexelt,
  a sziluettek nem lógnak a résbe/hitboxba; hamis (stub) WebGL-lel a menü,
  mind az 5 mód, álló+fekvő nézet, az 5 élet/föld-lock és a 2D tartalék
  (WebGL nélkül, illetve kontextusvesztés után) is lefutott. A shaderek
  fordítása és a valódi FPS csak böngészőben/élőben ellenőrizhető.
- ⚠️ Böngészős vizuális teszt (Chrome/Firefox/Safari/Edge, Android/iOS érintés,
  offline PWA-telepítés) ebben a környezetben nem volt futtatható — éles
  publikálás előtt érdemes valós eszközökön végigpróbálni.

## Korlátok

- A napi kihívás pályája azonos aznap; a nyilvános ranglista Supabase
  hátteret használ (lásd fent), nélküle/offline minden eredmény helyben
  tárolódik és sorban áll.
- A zene egyszerű szintetizált hurok, nem stúdiófelvétel.
- `file://` megnyitásnál a böngésző modul-/CORS-korlátozásai miatt a játék
  nem indul el minden böngészőben; HTTP-kiszolgálás (pl. GitHub Pages) kell.
