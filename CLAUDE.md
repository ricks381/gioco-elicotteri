# Gioco elicotteri: guida per chi lavora al progetto

Simulatore di elicotteri per iPad (SH-60B Seahawk e CH-47 Chinook). La specifica completa è `PROMPT.md`.

**All'inizio di ogni sessione** leggi questo file, `PROGRESSI.md` e solo le sezioni di `PROMPT.md` che servono alla fase in corso.

## L'utente

- Non è un programmatore e usa **solo un iPad** (Air M2, iPadOS 27.2.1). Non chiedergli mai terminale, F12 o localhost.
- Rispondi in **italiano semplice**. Prova tutto dal link: https://ricks381.github.io/gioco-elicotteri/
- Si fa **una fase alla volta**, poi ci si ferma e si aspetta il suo ok.
- Fine fase: pull request verso `main` e unione, controllo che la pubblicazione sia riuscita, link e foto, 5 righe (cosa è cambiato, cosa provare con le dita, cosa non convince).

## Regole che non si toccano

- Gli originali in `modelli/` non si modificano mai. Si lavora sulle copie in `public/modelli/`, generate da `npm run modelli`.
- Livrea del Chinook intatta ("U.S. ARMY", "157", stelle). Verniciatura a due toni del Seahawk intatta.
- Niente portaerei, navi grandi o combattimento. Solo materiale CC0 o con licenza libera, registrato in `CREDITI.md` **e** in `src/ui/crediti.ts`.
- Tutti i valori regolabili stanno in `src/config.ts`, commentati in italiano.
- Mai dichiarare gli fps misurati nel cloud: sono falsi.
- Mai schermo nero: ogni errore grave passa da `erroreGrave` in `src/core/errori.ts`.
- Niente segnaposto e niente pulsanti che non fanno nulla. Pulsanti di almeno 56 punti.
- **Ogni nuova funzione nasce con il suo comando su controller Xbox e touch**, e una fase non è finita se manca uno dei due. Regole, elenco dei tasti e come si aggiunge un'azione: `docs/controller.md`.
- Commit in italiano a ogni passo funzionante, poi push.

## Convenzioni

- Metri, chilogrammi, secondi. Y in alto, X a est, Z a sud. Il muso guarda verso **−Z**.
- Fisica a 120 passi al secondo fissi, con interpolazione nel disegno (`src/core/ciclo.ts`).
- Origine di ogni elicottero: sotto l'albero del rotore, circa all'altezza del baricentro. `suolo` in `src/vehicles/dati.ts` dice dove stanno le ruote.
- Nomi di file, variabili e commenti in italiano.
- Primo caricamento sotto **40 MB** (oggi 37,7; lo controlla `tools/prova.mjs`): prima di aggiungere file guardare cosa si può scaricare dopo, durante il menu (`Gioco.oggetti`, `Gioco.arruola`, `Dettagli`).
- Limiti dei modelli: LOD0 al massimo 90.000 triangoli. Meno di 200 disegni per fotogramma.
- **Mai due lavori pesanti nello stesso fotogramma**: vista dal gancio, ombre del mondo e riflessi del cielo fanno a turno (`src/fx/turni.ts`); un lavoro nuovo che non serve sempre chiede `raro()`. L'ombra dell'elicottero non si tocca mai.
- Per posare qualcosa sulla mappa si usa `mondo.appoggio(x, z)`: trova piazzali, moli e strade sopra il terreno.
- Le altezze nelle viste (`sguardo` in `dati.ts`) partono dal suolo, non dall'albero del rotore.

## Tecnologia

Vite, TypeScript strict, Three.js 0.188 (`three/webgpu` e TSL), Rapier. Versioni bloccate in `package.json`.
WebGPU con WebGL2 di riserva. Profondità invertita, curva colori ACES.

Attenzione, in questa versione di Three.js:
- `trackTimestamp` non c'è più: si usa `THREE.GPUTimer`.
- `renderer.info.render` si azzera a ogni fotogramma: va letto subito dopo `render()` (vedi `Gioco.disegna`).
- Chi disegna la scena su un'altra immagine (`RenderTarget`) deve darle lo stesso formato, gli stessi campioni e lo stesso `colorSpace` (`LinearSRGBColorSpace`) di quella grande, altrimenti si rifanno tutti i programmi a ogni passaggio.
- `DynamicDrawUsage` ricarica tutto l'attributo a ogni passata, anche se non è cambiato: per ciò che si aggiorna basta `needsUpdate`.
- La funzione `Fn(() => …)` di un materiale riparte **ogni volta che si prepara un programma nuovo**: mai creare lì dentro texture o altri oggetti pesanti (le immagini del terreno, 54 MB, si moltiplicavano). Si creano fuori, una volta sola.
- Assegnare un nuovo `scena.fogNode` (o `environmentNode`) fa rifare **tutti** i programmi: si crea una volta e poi si cambiano i valori degli `uniform`.
- Un attributo intero passato dai vertici ai punti arriva con piccoli errori: va arrotondato (`add(0.5).floor()`) prima di usarlo come indice o con `mod`.
- Gli oggetti a istanze contano come un disegno solo, ma ogni passata d'ombra ne aggiunge un altro: `castShadow` solo a ciò che da lì fa un'ombra che si vede (`Elicottero.faOmbra`).
- `varying(valore, 'nome').assign(…)` dentro `positionNode` **non funziona**: si dichiara `property('vec3', 'nome')`, la si assegna in `positionNode` e nel materiale la si legge con `varying(proprieta, 'vNome')`.
- `updateWorldMatrix(true, true)` di un pezzo non aggiorna i suoi fratelli: se servono anche quelli va chiamata sul genitore.
- Un materiale può leggere al massimo **16 immagini**: il terreno ne usa già 16. Per aggiungerne una bisogna toglierne un'altra o metterle insieme.
- Ciò che si sceglie in base a quello che vede la telecamera (riquadri di terreno e mare, alberi) va scelto **anche per la vista dal gancio** (`giu` in `Gioco.applica`): dall'alto guarda un suolo che nello schermo grande non c'è, e resterebbe nero.
- `PMREMGenerator.fromScene` restituisce un `CubeRenderTarget`.
- Mai creare una `Scene` nuova a ogni disegno: Three.js se la tiene in memoria per sempre.
- `motore.renderer` **può cambiare durante il gioco**: se la scheda video si interrompe ne nasce un altro (`src/core/motore.ts`). Non tenerne copie: chiederlo ogni volta a `motore`.
- In Rapier il terreno a triangoli ha bisogno di `FIX_INTERNAL_EDGES`, altrimenti ciò che striscia inciampa sulle giunture.
- Rapier pesa molto (1,7 MB compressi): si carica con `import()` solo quando serve.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm test` | test veloci (circa 20 s, a macchina libera: alcuni misurano il tempo di calcolo) |
| `npm run build` | controllo dei tipi e compilazione in `dist/` |
| `npm run foto -- cartella [scene] [--sequenza=12] [--passi=30] [--parametri="..."]` | foto o sequenze delle scene di controllo |
| `node tools/confronto.mjs cartella` | WebGPU e WebGL2 devono dare la stessa immagine: da fermi, in volo, con la corda, nella sabbia e sotto la pioggia (2 minuti) |
| `node tools/interfaccia.mjs cartella [menu\|missioni\|scritte\|salvataggio\|volo\|scelte\|impianti\|rampa\|corda\|soccorso\|mappa\|tempo\|suoni\|ascolto]` | tocchi, leve, trascinamenti e misure dei pulsanti su schermo da iPad (anche più parti insieme; senza nome tutte: circa 10 minuti). `scritte` = una scritta alla volta, mai sotto i pollici e leggibile, `suoni` = pagina di ascolto e volumi, `ascolto` = ciò che succede in volo arriva ai suoni, agli avvisi e alla radio |
| `node tools/suoni.mjs cartella [parole] [--wav] [--immagini]` | registra i suoni fuori dal tempo reale e li misura: volume, picco, bande, colpi al secondo, scatti (circa 40 s, con una parola pochi secondi). `--volo [seahawk\|ch47]` registra un volo vero dall'accensione allo spegnimento (serve `dist/`). Da lanciare a ogni modifica di `src/audio` o di `CONFIG.suoni` |
| `node tools/controller.mjs cartella [classico\|simulatore\|menu\|missioni\|mezzi\|pannelli\|focus\|muto\|tempo\|suoni\|prova]` | gioca con un controller finto: ogni azione nei due schemi, ruota, menu, scollegamento, foto, disposizione sconosciuta (anche più parti insieme; senza nome tutte tranne `prova`: circa 6 minuti) |
| `node tools/missioni.mjs [cartella] [dita\|controller\|realistica\|guai\|mare\|imprevisti\|persone] [id…]` | un pilota automatico (`tools/pilota.mjs`) gioca davvero lezioni e missioni con dita e controller finti, e i casi brutti (`guai`, `mare` e, per le missioni 4-8, `imprevisti`; circa 12 minuti; una parte sola 2-4). Con una cartella salva foto di ogni passo. `persone` = una persona normale, una pratica e una maldestra: da lì vengono i tempi delle stelle (`MEZZO=controller` per farle giocare col controller). Da lanciare a ogni modifica di `src/missioni`, del volo o della corda |
| `node tools/fluido.mjs` | in volo, con la corda, nella polvere e cambiando ora o meteo non si deve ricostruire nulla, e rifacendo i programmi la memoria non deve crescere (circa 60 s). Da lanciare a ogni modifica della grafica: nel cloud questo difetto non si vede, sull'iPad porta a 2 fps |
| `node tools/scatti.mjs [scene]` | cerca i singoli fotogrammi più pesanti degli altri: triangoli, dati e calcoli di ogni parte rispetto al solito (1 minuto) |
| `node tools/guasto.mjs [cartella]` | interrompe davvero la scheda video: il gioco deve ripartire da solo, stesso volo e stessa missione. Da lanciare se si tocca `motore.ts` o si creano cose che vivono sulla scheda video |
| `node tools/lunghi.mjs [giri] [primo]` | mezz'ora di gioco di fila (12 giri): la memoria non deve crescere |
| `node tools/prova.mjs cartella [breve]` | prova di 60 s, misure, peso del primo caricamento, schermata d'errore (circa 3 minuti; `breve` salta la prova) |
| `npm run modelli [-- seahawk\|ch47]` | rigenera le copie di gioco dagli originali (15 s; due minuti se cambia la forma). Alla fine `tools/dettagli.mjs` sposta le immagini che si vedono solo da vicino in `public/modelli/dettagli`. I file devono restare identici se non si tocca la regia |
| `npm run carichi`, `npm run persone` | rigenerano `carichi.glb` (oggetti, gancio, cinghie) e `persone.glb` (persona da soccorrere e addetto) |
| `npm run mondo` | rifà il terreno di 10 km (70 s): `public/mondo/altezze.bin`, `suolo.bin`, `alberi.bin`, `mappa.webp` e `src/world/tracciati.json` (strade, torrente). I luoghi stanno in `src/world/luoghi.json`, usato anche dal gioco. A ogni modifica: `npm test`, poi foto dall'alto delle strade toccate |
| `npm run superfici` | immagini di terreno ed edifici (`terreno-*.ktx2`, `edifici-*.ktx2`) da Poly Haven |
| `npm run piante` | alberi, cespugli ed erba con Blender (`piante*.ktx2`, `piante.bin`) |
| `python tools/effetti/sbuffi.py` | ridisegna le nuvolette di polvere (`public/effetti/sbuffi-*.webp`, circa 60 s) |
| `python tools/blender/incastri.py` | controlla che pale e coda non si tocchino mentre si ripiegano |
| `python tools/blender/fotografa.py file.glb cartella nome` | foto di un modello con Blender |

`foto`, `confronto`, `interfaccia`, `controller`, `missioni`, `fluido`, `prova` e `suoni --volo` usano `dist/`: prima serve `npm run build`. Vanno lanciati **in parallelo** per risparmiare tempo, ma due alla volta. `DIST=cartella` davanti al comando fa usare un'altra versione compilata: serve per confrontare prima e dopo.

Blender non è nel repository: serve un ambiente Python con `bpy`, `numpy`, `scipy`, `pillow`, `scikit-image` (percorso in `BLENDER_PYTHON`, altrimenti `/opt/blender-venv`).
Playwright e Chromium sono già nella macchina cloud: non vanno installati.

### WebGPU nel cloud

La macchina non ha scheda video. WebGPU funziona solo con il Chromium completo e SwiftShader e **non riesce a mostrare l'immagine sullo schermo**: le foto sarebbero nere. Per questo gli script aggiungono `fuorischermo=1`, che disegna su un'immagine da rileggere con `__sim.foto()`. È un limite del cloud, non del gioco.

## Parametri nell'indirizzo

Attivi ora: `heli` (seahawk, ch47), `hdg` (gradi), `pos` (x,z sulla mappa), `alt`, `cam` (con uno di questi tre si parte già in volo), `ora` (0-24), `hud=0`, `parti=1`, `diagnosi=1`, `prova=1`, `controller=1` (prova del controller), `suoni=1` (pagina per ascoltare ogni suono da solo), `webgl=1`, `fuorischermo=1`, `meteo` (sereno, nuvoloso, pioggia, vento, nebbia, sabbia), `seed` (numero: cambia le raffiche del vento), `carico` (nome di un oggetto di `src/loads/dati.ts`: si parte con quello appeso), `corda` (metri) e `missione` (l'`id` in `src/missioni/dati.ts`: si parte dalla sua introduzione).

## Interfaccia di prova

`window.__sim`: `stato()`, `imposta({vista, ora, meteo, parti, gira, risoluzione})`, `pausa(si)`, `avanza(passi)`, `vivi(secondi, {fps, disegna})`, `vola(id, {x, z, altezza, prua, mappa})`, `comandi({su, gira, avanti, destra}, modalita)`, `impianti({portellone, porta, pieghe, luci, faro}, id)` (in volo; con la telecamera `foto` il mondo è fermo), `corda({cala, muovi, aggancia, sgancia, appendi, metti, verricello})`, `inquadra(telecamera)`, `prepara()`, `finisci()`, `camera(posizione, bersaglio, mappa)`, `luoghi`, `muovi(id, gruppo, gradi)`, `provaParte(id, gruppo)`, `disegna()`, `foto()`, `config` (i valori di `config.ts`, da cambiare al volo per provare), `missione(id, presenta, elicottero)` (comincia una missione, senza introduzione se non si chiede), `missioni` (l'elenco), `audio()` (stato dell'audio, valori mandati ai suoni, ultimi suoni brevi).

**Coordinate**: senza `mappa: true` (terzo argomento `true` per `camera`) sono riferite al piazzale di casa, `BASE` in `src/world/luoghi.ts` (1130, 1900); con `mappa` sono quelle della mappa, come `pos` nell'indirizzo e `volo.adesso.posizione`. `__sim.luoghi` dà i nomi e le coordinate di tutti i posti.
Nel cloud un fotogramma dura secondi: nelle prove si tiene il gioco in pausa e si fa andare il tempo con `vivi(…)`. I carichi arrivano dopo l'avvio: `await __sim.gioco.arruolata`.

## Struttura

- `src/core` `tragitto.ts` (la telecamera passa da un'inquadratura all'altra scavalcando gli edifici), `riquadro.ts` (vista dal gancio), `glb.ts` (lettura dei modelli), motore, ciclo, parametri, statistiche, errori, prova automatica; `sessione.ts` (un volo dall'inizio alla fine), `telecamere.ts`, `leva.ts` (una leva sotto il dito), `risoluzione.ts` (se l'iPad rallenta: prima la risoluzione, poi erba e granelli, solo alla fine 30 fotogrammi costanti; poi risale), `impostazioni.ts` (scelte salvate), `album.ts` (foto tenute nel gioco), `salvataggio.ts` (tutto ciò che si ricorda, in un file con somma di controllo; solo testo, provabile da solo), `veglia.ts` (schermo acceso)
- `src/input` dita, controller e tastiera, che producono le stesse azioni: `azioni.ts` (elenco unico), `schemi.ts` (tasti), `ingressi.ts` (il centro), `lettore.ts`, `curve.ts`, `pressioni.ts`, `fuoco.ts` (iPadOS che toglie il focus alla pagina: conta se il controller parla ancora), `tastiera.ts`, `pilota.ts` (dalle azioni ai comandi di volo), `guidata.ts`, `scelte.ts`. Chi pilota, muove la corda o apre un menu legge solo le azioni
- `src/audio` tutti i suoni, calcolati e mai registrati. `ascolto.ts` guarda il gioco a ogni fotogramma e ne fa una fila di numeri (`canali.ts`, l'elenco unico), `eventi.ts` traduce ciò che succede in un attimo, `motore.ts` parla con Safari (sblocco, silenzioso, ripresa dopo una chiamata) e manda tutto al filo dell'audio (`processore.ts`), dove `banco.ts` mette insieme `elicottero.ts`, `continui.ts`, `ambiente.ts`, i suoni brevi (`ricette.ts` suonate da `voci.ts`) e il `limitatore.ts`. `esempi.ts` = luoghi e situazioni tipiche. **Da `banco.ts` in giù niente browser e niente oggetti nuovi mentre suona**: gli stessi calcoli girano in `test/suoni.test.ts` e `tools/suoni.mjs`. Un suono breve nuovo = una voce in `RICETTE` e `suona('nome')`; uno che dura = un canale in `CANALI`
- `src/missioni` missioni e lezioni. **Per aggiungerne una basta una voce in `dati.ts`** (luogo, ora, tempo, oggetti, naufraghi, persone che salutano, frasi alla radio, elicottero a scelta o da trasportare, lista dei passi; `succede` in un passo cambia meteo e vento o fa parlare la radio; i campi sono spiegati in `tipi.ts`). `motore.ts` = passi, aiuti e misure, senza grafica e provabile da solo; `incarico.ts` lo collega al volo: prepara il mondo, tiene i punti di controllo, alla fine rimette tutto com'era; `voto.ts` = stelle e spiegazioni; `archivio.ts` = stelle e record salvati; `segnale.ts` = cerchio e colonna di luce, un disegno solo
- `src/physics` volo, senza grafica e provabile da solo: `volo.ts` mette insieme `rotore.ts`, `turbina.ts`, `carrello.ts`, `controllo.ts` (il pilota automatico), `atmosfera.ts`, `mondo.ts` (terreno, mare e ostacoli), `onde.ts` (le onde: le stesse per disegno e galleggiamento), `terreno.ts` (pericolo terreno vicino), `ventoRotore.ts` (**l'unico** calcolo dell'aria del rotore: tutto ciò che si muove legge da lì)
  - corda e carichi: `corda.ts` (la fisica: due estremi e una molla), `filo.ts` (i 32 punti che si vedono), `carico.ts` (un oggetto: urti, aria, galleggiamento), `persona.ts`, `trasporto.ts` (un elicottero appeso all'altro)
- `src/loads` oggetti da sollevare: `dati.ts` (pesi, forme, attacchi), `operazioni.ts` (mette insieme tutto durante un volo), `cortile.ts` e `posti.ts` (dove stanno, anche salvati), `attrezzo.ts` e `funi.ts` (disegno di corda e gancio), `modelli.ts` (tutti gli oggetti in pochi disegni), `murati.ts` (oggetti fatti con i pezzi dei mezzi), `imbraco.ts` e `cinghie.ts` (cinghie molli e tese), `sagoma.ts` (contorno giallo), `soccorso.ts` e `squadra.ts` (persona e addetto al verricello)
- `src/vehicles` dati reali degli elicotteri (`dati.ts`), modello (`elicottero.ts`), pale che girano (`rotori.ts`), `materiali.ts` (vernice, vetri, usura), `dettagli.ts` (immagini nitide che arrivano durante il menu), `impianti.ts` (portellone e ripiegamento), `luci.ts`, `piloti.ts`, `cruscotto.ts` (strumenti con dati veri)
- `src/world` il mondo. **Tutto ciò che è fermo si unisce in pochi disegni**: non aggiungere `Mesh` sparse
  - forma: `generatore.ts` e `genera.ts` (aprono i file di `public/mondo` fuori dal filo principale), `rilievo.ts` (altezze, uguali per fisica e disegno), `suolo.ts` (che cosa c'è in un punto: materiale, strada, campo), `luoghi.ts` e `luoghi.json` (dove stanno le cose)
  - natura: `terreno.ts` (riquadri di `riquadri.ts` e materiali), `mare.ts`, `piante.ts`, `erba.ts`, `rocce.ts`, `opaco.ts` (terra che non luccica), `cielo.ts` con `aria-cielo.ts` e `nubi.ts`, `sole.ts`, `luce.ts` (la luce del momento, per chi se la calcola da sé), `ombraMonti.ts`, `meteo.ts` (i sei tempi e i passaggi)
  - costruzioni: `cantiere.ts` (pezzi semplici da unire: scatole, tubi, lastre, urti), `muratura.ts` (il loro unico materiale), `superfici.ts`, `edifici.ts`, `costruzioni.ts` (mette insieme i quartieri), `aeroporto.ts`, `campo.ts` (maniche a vento), `isolotto.ts`, `faro.ts`, `paese.ts`, `porto.ts`, `fuorimano.ts` (rifugio, segheria, deserto), `strade.ts`, `luci.ts` (tutte le lampade in un disegno)
  - `presenze.ts`: ombre e vista dal gancio saltano i disegni di cui lì non si vede nemmeno un pezzo. **Un disegno sparso nuovo va registrato lì**
  - cose vive: `traffico.ts`, `barche.ts`, `mezzi.ts`, `mobili.ts` (molti pezzi mobili in un disegno), `gabbiani.ts`, `aria.ts` (fumo e bandiere), `figura.ts` (una persona fatta di pezzi mobili, con i suoi gesti), `segnalatore.ts` (addetto alla piazzola), `persone.ts` (tre persone che salutano, in un disegno solo)
- `src/fx` tutto ciò che il rotore alza, e l'ultima mano all'immagine: `turni.ts` (chi lavora in questo fotogramma), `effetti.ts` (mette insieme), `scia.ts` (il vento del rotore per la scheda video: **uno solo**, lo stesso per polvere, erba, acqua, bandiere), `superfici.ts` (che cosa c'è sotto e quanto si alza), `polvere.ts` (il calcolo, provabile da solo), `nuvola.ts` (foschia con volume e sbuffi, a metà risoluzione), `vortici.ts` (rumore a tre dimensioni), `granelli.ts`, `scarichi.ts` (aria calda e fumo), `pioggia.ts`, `ombre.ts` (mappa dell'elicottero e cascate del mondo), `contatto.ts`, `composizione.ts` (unisce i livelli)
- `src/ui` `menu.ts` (menu iniziale), `voloLibero.ts` (tutto per partire, in una schermata), `elenco.ts` (missioni e lezioni), `missione.ts` (obiettivo in volo, introduzione, voto), `allarmi.ts` (pericoli, in ordine d'importanza, con il loro suono), `radio.ts` (torre, faro e chi parla nelle missioni; `Copione` = come reagisce a ciò che succede), `turno.ts` (**una scritta alla volta**: decide chi si vede tra pericolo, messaggio, radio e consiglio; gli avvisi stanno sotto le 56 lettere e un test lo controlla), `consigli.ts` (primo volo), `suoni.ts` (pagina di ascolto e scheda dei volumi), volo (`volo.ts`, `leve.ts`, `strumenti.ts`, `gancio.ts`, `segnali.ts`, `ruota.ts`, `azioniVolo.ts`), mappa a tutto schermo (`mappa.ts`), "Ora e meteo" (`oraMeteo.ts`), impostazioni, `salvataggio.ts` (scheda: esporta e importa), foto e album, diagnosi, crediti, prova; per il controller `regia.ts` (collega gli ingressi alle schermate), `navigazione.ts` (selezione nei menu), `scritte.ts` e `glifi.ts` (suggerimenti con le icone dei tasti), `controller.ts`, `disegnoController.ts`, `provaController.ts`
- `tools` preparazione dei modelli e controlli; `finitura.mjs` (texture KTX2 e versioni leggere)
- `tools/mondo` `genera.py` (regia del terreno), `rilievo.py` (montagne, coste, dune, torrente), `attrezzi.py` (erosione, frane, scrittura dei file), `superfici.mjs`; `tools/piante` alberi ed erba
- `tools/blender` completamento dei modelli: `seahawk.py` e `chinook.py` (regie), `officina.py` (attrezzi comuni alle due), `pilota.py`, `vetri.py`, `pezzi.py`, `forme.py`, `texture.py`; per il Chinook `curve.py` (arrotonda la fusoliera), `ingrandisci.py` (texture più nitide), `plancia.py` (disegna cruscotto e consolle). Per i carichi `banco.py` (attrezzi), `oggetti.py` (gli oggetti), `carichi.py` e `persone.py` (regie). Con `BOZZA=1` si controlla solo la geometria in 6 s. Attenzione al verso dei triangoli: Blender mostra anche le facce rovesciate, il gioco no
- `docs/fase7.md`, `docs/fase8.md` le richieste dell'utente per le Fasi 7 e 8, parola per parola
- `docs/modelli.md` cosa è separato e cosa no nei due modelli
