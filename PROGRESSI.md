# Progressi

## A che punto siamo

La Fase 7 è completa: **7A Suoni** e **7B Menu, addestramento e missioni 1-3** approvate; **7C Missioni 4-8, scritte e salvataggio** approvata il 25 dicembre 2026 ("la 7C va bene, ma non cominciare la 8"). La richiesta completa è in `docs/fase7.md`. **La Fase 8 è finita** nella notte tra il 25 e il 26 dicembre 2026: l'utente l'ha chiesta tutta insieme, senza aspettare il suo ok tra un blocco e l'altro. **Ora si aspettano le sue prove sull'iPad**; da qui in poi vale di nuovo una fase alla volta. La richiesta completa è in `docs/fase8.md`.

| Fase | Stato |
|---|---|
| 0. Basi | fatta |
| 1. Volo | fatta |
| 2. Seahawk | fatta, fluida su iPad |
| 3. Chinook | fatta, fluida su iPad |
| 4. Corda e carichi | fatta e approvata, fluida su iPad |
| Controller Xbox | fatto e approvato |
| 5. Mondo | fatta e approvata, 60 fps su iPad |
| 6. Effetti | fatta e approvata, 60 fps su iPad |
| 7A. Suoni | fatta e approvata |
| 7B. Menu, addestramento, prime missioni | fatta e approvata |
| 7C. Altre missioni e salvataggio | fatta e approvata |
| 8. Rifinitura | fatta nella notte del 25 dicembre 2026, da provare su iPad |

## Fase 8: diario della notte

**Commit di partenza: `6b17857`** (main, 25 dicembre 2026 sera, 350 test superati). Per tornare indietro basta ripartire da lì.

Ogni voce di `docs/fase8.md` è **fatta** o **rimandata** (con il motivo). Le voci segnate "da confermare sull'iPad" sono fatte e provate nel cloud, dove però manca una scheda video vera.

| Blocco | Cosa | Stato |
|---|---|---|
| 1.1 | Scheda video che si interrompe | **fatta** (da confermare sull'iPad): il motore grafico rinasce sulla stessa tela, volo e missione restano in memoria. Prova: `node tools/guasto.mjs` |
| 1.2 | Voli lunghi, memoria | **fatta**: `node tools/lunghi.mjs 12` (12 giri = mezz'ora di gioco), dal giro 8 in poi tutto fermo. Trovati e corretti due difetti veri: la corda ristesa in un altro posto dopo un volo "esplodeva" e il gioco si fermava con l'errore; i riflessi del cielo lasciavano in memoria una scena nuova a ogni cambio di luce |
| 1.3 | Calore, qualità a piccoli passi | **fatta** (da confermare sull'iPad): risoluzione, poi erba e granelli che svaniscono piano, poi 30 costanti; l'attesa prima di riprovare raddoppia. Prove con un iPad finto in `test/comandi.test.ts` |
| 1.4 | Pilota maldestro | **fatta**: `node tools/missioni.mjs persone` fa giocare una persona normale, una pratica e una maldestra: finiscono tutto ciò che giocano, nessuna missione si blocca. Tempi delle stelle allargati su di loro: la maldestra prende quasi sempre 2 o 3 stelle |
| 1.4 bis | Stelle: 2 al primo tentativo, 3 con un po' di pratica | **rimandata**: la persona normale finta ne prende 3 già al primo colpo, quindi può essere troppo facile. Con le persone finte non si può fare meglio: in Primo volo e nella Gola la normale e la pratica differiscono di 6 secondi o meno. Servono i tempi veri dell'utente al primo tentativo; poi si cambiano solo i `tempi` in `src/missioni/dati.ts` |
| 2.1 | Singoli rallentamenti | **fatta** (da confermare sull'iPad): i lavori pesanti che ogni tanto capitavano nello stesso fotogramma ora fanno a turno (`src/fx/turni.ts`); l'ombra delle montagne e l'erba si rifanno un pezzo alla volta; le funi si stendono in metà tempo. Si misura con `node tools/scatti.mjs` |
| 2.2 | Scene pesanti più leggere | **fatta**: edifici, auto, barche e mare si saltano nelle passate dove non se ne vede nemmeno un pezzo (`src/world/presenze.ts`), scogli lontani e granelli più leggeri. Triangoli: vista dal gancio un terzo in meno, ombre fino alla metà, immagine grande 8-14% in meno; foto uguali |
| 2.3 | Primo caricamento sotto 40 MB | **fatta**: da 44,3 a 37,7 MB. Le immagini nitide dei due elicotteri si scaricano durante il menu (`tools/dettagli.mjs`, `src/vehicles/dettagli.ts`) |
| 3.1 | Planata con carico pesante | **fatta**: il carico lasciato a terra in corsa striscia e si ferma (18 carichi su 18 interi). Prove in `test/planata.test.ts` |
| 3.2 | Cielo in Volo libero | **fatta**: pannello su tre righe basse, telecamera quasi rasoterra: il cielo riempie la metà alta |
| 3.3 | Corda contro uno spigolo | **fatta**: la corda del gancio si piega sullo spigolo di un edificio, scivola e tira da lì; tornando indietro si stacca. Prove in `test/corda.test.ts` |
| 3.3 bis | Corda su due spigoli insieme, attorno agli oggetti sciolti, e cavo del verricello | **rimandata**: con più pieghe la fisica della corda, che oggi ha due soli estremi, andrebbe riscritta, e la richiesta era di non renderla instabile |
| 3.4 | Rilettura delle scritte | **fatta**: rilette tutte, tre corrette; mai sotto i pollici (`interfaccia scritte`) |
| 4a | Alberi lontani | **fatta**: le foto degli alberi prendono luce e ombra vere, fanno ombra a terra e passano gradualmente da un lato all'altro |
| 4b | Nuvola di polvere da lontano | **fatta**: grandi volute al posto del contorno squadrato |
| 4c | Viso delle persone | **fatta**: occhi, naso, bocca, orecchie, una barba; mani e spalle arrotondate |
| 4d | Cinghie molli | **fatta**: pieghe rotonde, fettuccia di piatto. Prova in `test/funi.test.ts` |
| 4e | Pezzetti di carta | **fatta**: foglietti piegati che rotolano, qualcuno di cartone |
| 4f | Maniche del pilota | **fatta**, in tutti e due gli elicotteri: guardando in basso si vedono petto, braccia e mani interi (prima erano gusci vuoti) |
| 4g | Tessuto dei sedili | **fatta** (Seahawk): da vicino si vedono i fili della trama |
| 4h | Casse piccole dentro il Chinook | **rimandata**: l'utente ha chiesto di lasciarle fuori |
| 5.1 | Giocare tutto e correggere dieci difetti | **fatta**: menu, lezioni, 8 missioni, volo libero, impostazioni, foto, salvataggio, con dita e controller; i dieci difetti sono qui sotto, tutti corretti |
| 5.2 | Scene di controllo A-H | **fatta**: rifatte con la versione di partenza e con quella finale, affiancate e misurate: nessuna è peggiorata, la G ha gli alberi lontani illuminati meglio |
| 5.3 | Tutti i test | **fatta**: esiti qui sotto |
| 5.4 | Pulizia e documenti | **fatta**: tolte due righe di codice mai usate; non c'erano file inutili sicuri da togliere. CLAUDE.md e PROGRESSI.md aggiornati; i crediti non cambiano, perché non è entrato materiale di altri |

### Esito dei test sull'ultima versione

Il codice di gioco è fermo dal commit `71a3b85`; dopo sono cambiati solo i documenti. Nessun test fallito.

| Prova | Esito |
|---|---|
| Test veloci (fisica compresa) | 376 superati; uno solo saltato, come prima della Fase 8 |
| Dita: interfaccia / lezioni e missioni | 183 su 183 / 14 su 14 |
| Controller: comandi e menu / lezioni e missioni | 196 su 196 / 14 su 14 |
| Missioni in Realistica / guai / mare / imprevisti | 18 su 18 / 11 su 11 / 11 su 11 / 12 su 12 |
| Persone finte: maldestra, normale, pratica / normale col controller | 46 su 46 / 14 su 14 |
| Fluido (non si ricostruisce nulla in volo) | 13 su 13 |
| Confronto WebGPU e WebGL2 | superato |
| Scheda video interrotta | 7 su 7 |
| Mezz'ora di gioco, memoria | 9 su 9 |
| Prova automatica, misure, peso, errore leggibile | 5 su 5 |
| Suoni | superato |
| Ricerca di fotogrammi pesanti | con due elicotteri il peggiore ha gli stessi triangoli del solito |

### I dieci difetti più evidenti, trovati giocando tutto con dita e controller (blocco 5)

1. **Strumenti poco leggibili** su sabbia, cemento e cielo chiari: ora lettere, scala, barre e freccia del vento hanno un bordo scuro. Corretto.
2. **Numeri che trasparivano** dietro introduzione, voto, pausa, "Ora e meteo" e anteprima della foto: a gioco fermo restano solo paesaggio e pannello. Corretto.
3. **Pulsanti sopra la quota**: spostando le leve verso il centro, "Cala gancio" e "Hovering" coprivano velocità e quota. Ora si fermano accanto (`numeri` in `CONFIG.comandi`). Corretto.
4. **Consiglio fuori posto**: "Spingi avanti la leva destra per partire" restava anche con l'hovering acceso o la corda calata, a volte per sempre. Corretto.
5. **Vano del Chinook quasi nero** dalla telecamera Rampa: chi guarda da dentro trova le plafoniere accese, e un po' più forti. Corretto.
6. **Suggerimenti del controller** scritti sopra il testo che scorre, nelle pagine lunghe: ora hanno uno sfondo pieno. Corretto.
7. **"m dal suolo" sopra il mare**: ora "m dall'acqua", e il gancio "in acqua" invece che "a terra". Corretto.
8. **Nomi della mappa** nascosti dalla scritta in alto e dalla scheda in basso: si mettono altrove. Corretto.
9. **Pausa con parole tecniche** ("dal browser"): resta solo il motivo. Corretto.
10. **Voto su due righe di pulsanti** nelle missioni 5 e 6: ora una sola. Corretto.

### Decisioni prese stanotte

- **Dopo un'interruzione della scheda video il volo riprende subito**, senza pausa: lo schermo resta coperto per qualche secondo con una spiegazione. Riparte un gradino più leggero. Se succede più di quattro volte in quattro minuti si smette di provare e compare il messaggio di prima, con "Riprova".
- **Due stelle anche con una cosa andata male** (`src/missioni/voto.ts`): prima un solo incidente ne lasciava una anche a chi aveva volato bene. Con due cose andate male resta una stella. Tre stelle come prima.
- **Tempi delle stelle** presi da persone finte (`node tools/missioni.mjs persone`), non più dal pilota perfetto: tre stelle a circa 1,15 volte il tempo di una persona normale, due a circa 1,85 volte. È una scelta larga: meglio una stella in più che una missione frustrante (vedi 1.4 bis).
- **Planata**: il carico pesante, se la discesa è corretta, tocca prima dell'elicottero, si sgancia e striscia per qualche metro. Il modo di volare in planata non è cambiato.
- **Corda sullo spigolo**: un solo spigolo alla volta, solo contro gli edifici fermi e solo per la corda del gancio (non per il verricello). Così la fisica resta stabile.
- **Immagini nitide degli elicotteri** (cabina e fusoliera da vicino) scaricate mentre si guarda il menu: chi parte subito le vede arrivare dopo qualche secondo.
- **30 fotogrammi costanti** (`PROMPT.md` §17) solo come ultima risorsa, con risoluzione ed erba già al minimo da 6 secondi; ogni tanto si riprova a 60.

## Per chi continua dopo la Fase 8

La Fase 8 è stata fatta di notte senza l'utente: **quasi nulla di ciò che c'è nel diario qui sopra è stato provato su un iPad vero**. Prima di altro lavoro servono le sue impressioni e una prova di 60 secondi (`?prova=1`) da confrontare con le misure qui sotto.

### Da confermare sull'iPad

1. **I minimi di fotogrammi** in volo basso, con la corda e con due elicotteri (erano 45-47 con medie a 60): nel cloud si misura il lavoro, non il tempo. Se restano, guardare con `node tools/scatti.mjs` che cosa capita insieme.
2. **Interruzione della scheda video**: provata interrompendola apposta in Chromium. Safari può comportarsi in un altro modo.
3. **Calore**: i passi di qualità sono tarati su un iPad finto (`test/comandi.test.ts`). I valori stanno in `CONFIG.qualita`.
4. **Tempi delle stelle** (`tempi` in `src/missioni/dati.ts`): vengono da tre persone finte e sono larghi. Chiedere all'utente tempo e stelle del primo tentativo, poi stringerli (vedi 1.4 bis).
5. **Le missioni 4-8**: l'utente ha approvato la 7C senza dire quali ha giocato, né con quali comandi.
6. **Audio** che parte senza toccare lo schermo, schermo che resta acceso, salvataggio che resta dopo settimane senza aprire il gioco (Safari può rifiutare la richiesta di tenerlo).

### Difetti ancora aperti

1. **Importare un salvataggio chiede un dito** anche a chi gioca col controller: è una regola di Safari e non si può aggirare. Il gioco lo spiega.
2. **La corda si piega su uno spigolo alla volta**, solo contro gli edifici fermi e non per il verricello: attorno a un oggetto o a due spigoli tira ancora in linea retta.
3. **Seahawk ripiegato lungo 13,15 m** contro i 12,5 veri, perché il modello ha la torretta sul muso.
4. **Chinook**: con la rampa chiusa resta aperto il portello alto, come nei veri; dei tre ganci lavora quello centrale.
5. **Erba**: dritto dall'alto i ciuffi svaniscono.
6. **Primo caricamento: 37,7 MB su 40.** Lo controlla `tools/prova.mjs`.

### Lasciato fuori apposta

- Casse piccole da caricare a bordo del Chinook spingendole col gancio (`PROMPT.md` §5.3, facoltativo): l'utente ha chiesto di non farle.

### Da sapere

- **Aggiungere una missione**: una voce in `MISSIONI` (`src/missioni/dati.ts`). Elenco, mappa, segnale, voto, radio e pilota automatico la trovano da soli; `test/missioni.test.ts` controlla che i dati abbiano senso. Poi `node tools/missioni.mjs dita id`.
- **Il pilota automatico non è una persona**: legge la distanza al metro e non si distrae. Se si schianta, prima di toccare la missione guardare la traccia dell'incidente (`INCIDENTE a … dal suolo, in x,z`).
- **Una scritta nuova in volo** passa da `Turno` e resta sotto le 56 lettere, altrimenti `test/scritte.test.ts` fallisce.
- **Un dato nuovo da ricordare** va aggiunto anche in `src/core/salvataggio.ts`, altrimenti non finisce nel file.
- **Spazio per la grafica**: nelle viste peggiori si è vicini a 200 disegni; il terreno usa già tutte le 16 immagini permesse. A ogni modifica della grafica `node tools/fluido.mjs`.
- **Blender** non è nel repository. Versioni usate: Python 3.13, `bpy` 5.3.1, `numpy` 2.5.5, `scipy` 1.18.1, `pillow` 13.0.0, `scikit-image` 0.26.0. Serve anche a `npm run mondo` e `npm run piante`.
- **Controller**: ogni funzione nuova ha bisogno di un comando su controller e touch (`docs/controller.md`, "Aggiungere una funzione nuova").

## Fase 0: cosa c'è

- Originali spostati in `modelli/` (contenuto identico, verificato con l'impronta del file) e ispezionati: `docs/modelli.md`.
- Copie di gioco in metri, muso a −Z, con le parti mobili separate e nominate. Pesano 5,1 MB in totale.
- Vetrina: i due elicotteri sul piazzale alle 17:30, telecamera con le dita, vista "Parti mobili" che le mostra una per una.
- Pagina di diagnosi, prova automatica di 60 secondi, crediti, numero di versione, messaggio d'errore leggibile.
- Test veloci e strumenti di controllo (elenco in `CLAUDE.md`).
- Pubblicazione automatica a ogni modifica di `main` (`.github/workflows/pubblica.yml`).

## Fase 1: cosa c'è

- Fisica di volo di tutti e due gli elicotteri: rotori, turbine, carrelli, effetto suolo, urti, incidenti. Test 1 e 2 di `PROMPT.md` §18 superati.
- Modalità assistita e realistica, tasto Hovering.
- Leve per i pollici che nascono sotto il dito, strumenti, allarmi, pausa, impostazioni salvate, modalità foto, tastiera e gamepad.
- Cinque telecamere: esterna, abitacolo, gancio, portellone o rampa, cinematica.
- Terreno di prova di 5 km con colline, campi, strade bianche, cipressi e boschi; campo di volo con hangar, manica a vento, serbatoio e due piazzole lontane.
- Risoluzione che si regola da sola per restare fluidi. La prova automatica ora comprende un volo basso.

## Fase 2: cosa c'è

- Modello del Seahawk completato in Blender (`tools/blender/seahawk.py`): 89.642 triangoli, più due versioni leggere per quando è lontano. Vernice, scritte e due toni dell'originale intatti: confrontati fianco a fianco con l'originale nella stessa luce.
- Aggiunti: vetri, due piloti, collettivi, giunto della coda pieghevole, luci di posizione, faro orientabile, gancio del verricello, imbracatura di soccorso, finestrino del portellone.
- Rotore di coda spostato a destra e inclinato di 20°, come sul vero SH-60B.
- Materiali: vernice opaca con rilievo di pannelli e rivetti, spigoli consumati, olio, fuliggine, polvere; vetri che riflettono il cielo.
- Strumenti dell'abitacolo con i dati veri del volo. I piloti muovono testa, mani e piedi con i comandi.
- Pulsanti nuovi in volo: luci di posizione e faro, portellone, ripiegamento di pale e coda (20 s, solo a terra e a rotore fermo; da ripiegato il motore non parte).
- Ombre più nitide in vetrina e in modalità foto quando si è vicini.
- Misure con il nuovo modello: al massimo 193 disegni e 385.000 triangoli per fotogramma, 215 MB di memoria grafica stimata, circa 26 MB da scaricare in tutto.

## Fase 3: cosa c'è

- Modello del Chinook completato in Blender (`tools/blender/chinook.py`): da 15.386 a 89.444 triangoli, più due versioni leggere. **Livrea dell'originale intatta**: disegno, scritte e stelle sono quelli del file, confrontati fianco a fianco con le foto dell'originale.
- Due rotori nuovi, sfasati di 60° e in senso opposto: in un giro completo le pale restano ad almeno 1,35 m (test 6 di `PROMPT.md` §18, `test/rotori.test.ts`). Piatti oscillanti e aste seguono davvero i comandi; da ferme le pale si piegano sotto il loro peso.
- Rampa in 8 secondi: scende, poi si ribaltano le due passerelle. Porta anteriore in due metà, quella bassa fa da scaletta. Pulsanti nel pannello dell'elicottero.
- Vano di carico con 12 plafoniere che si accendono quando si apre qualcosa o con le luci. Oblò veri, forati.
- Fusoliera arrotondata, carrelli, ganci, scarichi bruniti, antenne, tergicristalli, due piloti.
- Cruscotto, consolle e pannello sul soffitto ridisegnati nitidi (`tools/blender/plancia.py`); gli strumenti leggono il volo.
- Il verde al sole basso della sera tende al dorato, in ombra resta scuro ma leggibile: si regola con `tinta` e `luceCielo` in `config.ts`.
- Misure nel cloud (fps esclusi, perché sarebbero falsi): al massimo 198 disegni e 435.000 triangoli per fotogramma nelle viste provate, circa 245 MB di memoria grafica stimata, 37 MB il gioco intero.
- Corretti per tutti e due: le lampade restavano spente dopo la vista "Parti mobili"; il cielo diventava di un colore solo da certe angolazioni.

## Fase 4: cosa c'è

- **Corda vera** (`src/physics/corda.ts`): tira e non spinge mai, cede al massimo dell'1,2%, da 0 a 40 m a 3 m/s. Il gancio pesa 25 kg, pende, si appoggia agli oggetti e non ci entra. Test 3, 4 e 5 di `PROMPT.md` §18 superati (`test/corda.test.ts`).
- **Aspetto della corda** (`src/physics/filo.ts`): 32 punti; molle si piega e si adagia a terra, tesa vibra, in velocità s'incurva e sventola. Gancio con sicura a molla, che a terra si corica.
- **Undici oggetti** sul piazzale: barile 200 kg, cassa 500, rete di merci 900, automobile 1.400, tronchi 1.500, container vuoto 2.300, fuoristrada 2.500, masso 3.500, camion 8.000, container pieno 10.000, caccia 14.500 (troppo pesante per tutti e due). Ognuno con cinghie, rete o cappio che da molli ricadono e da tese si stendono.
- **Il Chinook solleva il Seahawk** ripiegato (6.190 kg), come nei recuperi veri.
- **Aggancio facile**: entro 2,5 m contorno giallo, nome e peso, poi un tocco su *Aggancia*. Messaggi chiari se è troppo pesante, se è fisso a terra o se non si può. In volo *Sgancia* va tenuto premuto mezzo secondo.
- **Riquadro con la vista dal gancio**, che si può chiudere. Strumenti: metri di corda, altezza del carico, oscillazione, peso e peso massimo.
- **Verricello del Seahawk**: 75 m, 270 kg, con portellone aperto e addetto alla soglia. A ovest del piazzale c'è una persona da recuperare e riportare a terra.
- In *Assistita* le oscillazioni si smorzano da sole; in *Realistica* restano al pilota. Gli oggetti restano dove li si lascia anche chiudendo il gioco; dal pannello dell'elicottero si rimettono al loro posto.
- Indirizzo: `?carico=camion&corda=15` parte già con il carico appeso (`auto` = un'automobile).
- Test 8 (galleggiamento) superato con un'acqua simulata: il mare vero arriva nella Fase 5.
- Misure nel cloud (fps esclusi, perché sarebbero falsi): al massimo circa 230 disegni e 580.000 triangoli per fotogramma con tutto il piazzale inquadrato, compreso il riquadro (21 disegni, un fotogramma sì e uno no), circa 288 MB di memoria grafica stimata. Primo caricamento circa 43 MB; le persone (4,7 MB) si scaricano dopo.

### Corretto dopo la prova sull'iPad: 2 fps con la corda calata

- **Segnalato dall'utente** il 24 dicembre 2026: appena cala la corda il gioco va a circa 2 fps.
- **Causa**: l'immagine del riquadro "vista dal gancio" non dichiarava lo spazio colore. Per Three.js era diversa da quella grande, così a ogni passaggio dall'una all'altra buttava e ricostruiva i programmi della scheda video: circa 30 ogni due fotogrammi. Nel cloud costano pochissimo, sull'iPad molto.
- **Correzione**: stesse caratteristiche per le due immagini (`src/core/riquadro.ts`), programmi rifatti da 13 a 0 per fotogramma. In più corde e cinghie non si ricaricano per intero a ogni passata (`src/loads/funi.ts`): da 4,8 a 0,8 MB per fotogramma.
- **Perché non succeda più**: `node tools/fluido.mjs` conta ciò che si ricostruisce a ogni fotogramma. La prova di 60 secondi (`?prova=1`) ora ha una scena con la corda calata, al posto di quella da 30.000 particelle, che ha già dato la sua risposta.
- **Confermato dall'utente sull'iPad** il 24 dicembre 2026: con la corda calata il gioco è fluido. Mancano ancora i numeri della prova di 60 secondi con la scena nuova.

## Controller Xbox: cosa c'è

- **Tutto il gioco si fa dal controller**, dalla vetrina all'atterraggio: volo, corda, verricello, porte, rampa, luci, faro, motori, telecamere, foto, impostazioni e ogni altra schermata. I comandi con le dita ci sono tutti come prima.
- **Un elenco unico di azioni** (`src/input/azioni.ts`): dita, controller e tastiera producono le stesse. Un test fallisce se a un'azione manca il comando sul controller o sul touch.
- Schemi Classico, Simulatore e Personalizzato; ruota delle azioni tenendo View, con il gioco al 20%; "tieni premuto" con un cerchio che si riempie.
- Con le levette ferme il comando è 0 esatto. Prove nel cloud: con levette difettose l'elicottero si ferma come se nessuno lo toccasse, e in hovering un tocco di levetta lo sposta di circa 35 cm.
- Appena si usa il controller i comandi a schermo svaniscono e i suggerimenti mostrano A, B, X, Y; un tocco riporta tutto.
- Controller scollegato o app in secondo piano: gioco fermo e comandi azzerati. Ciò che era premuto non vale finché non si rilascia.
- Impostazioni, scheda Controller: disegno con le funzioni, sensibilità, zone morte, inversioni, levette scambiate, tasti da cambiare.
- `?controller=1`, anche da *Altro*: prova del controller con i valori in tempo reale.
- Nuovo anche per le dita: comandi fini, orientare il faro, ricentrare la telecamera, inclinare e nascondere le scritte nelle foto, "Le mie foto".
- L'elenco delle parti mobili ora sta tutto nello schermo (prima le ultime finivano sotto i pulsanti).
- **Da confermare sull'iPad**: vedi in fondo a `docs/controller.md`.

## Fase 5: cosa c'è

- **Mappa di 10 × 10 km** (`tools/mondo/genera.py`, 70 s per rifarla): costa a ovest, montagne a nord-est fino a circa 1.200 m con neve, colline coltivate, deserto con dune e un altopiano a sud-est, gola con torrente. Montagne scavate dall'acqua e dalle frane, non disegnate a mano. Oltre il bordo il paesaggio continua fino all'orizzonte; ai confini il gioco avvisa e riporta indietro.
- **Terreno** (`src/world/terreno.ts`): dettaglio che cambia con la distanza senza scatti, dieci materiali veri mescolati (sabbia, erba, roccia, ghiaia, fango, neve, terra, asfalto, sottobosco). La stessa forma serve alla fisica, quindi le ruote toccano ciò che si vede.
- **Mare** (`mare.ts`, `onde.ts`): le onde che si vedono sono quelle su cui galleggiano oggetti e barche. Schiuma a riva, fondale che traspare. Il test 8 ora vale sul mare vero.
- **Aeroporto**: pista di 2.000 m con numeri e luci, rullaggi, sei piazzole, tre hangar aperti, torre, caserma dei pompieri, carburante, parcheggio, recinzione con cancello sulla strada, aerei fermi, mezzi di servizio che girano, addetto che segnala con le braccia.
- **Isolotto del faro**: seconda base, con piazzola, faro la cui luce gira, casa, pontile, vento che dietro la scogliera si fa irregolare.
- **Paese** con chiesa, piazza e vie, **porto** con moli, gru, barche e container, **segheria**, **rifugio** a 850 m con spiazzo inclinato, **deserto** con forte in rovina, aereo abbandonato e accampamento.
- **33 km di strade** con una trentina di mezzi che seguono la carreggiata, rallentano e si fermano davanti agli ostacoli. Barche, gabbiani, fumo, bandiere e maniche a vento seguono il vento vero.
- **67.000 alberi** di sei tipi e l'erba attorno all'elicottero.
- **Quattro oggetti nuovi da sollevare**: aereo da turismo 750 kg, gommone 1.600, furgone 3.800, autobus 11.000. Gli oggetti ora sono sparsi per la mappa.
- **Mappa a tutto schermo**: pulsante Mappa o View sul controller; si sposta e si ingrandisce, si sceglie una destinazione (in volo si vedono direzione e distanza) e si può ripartire da sette luoghi con "Parti da qui" (X sul controller).
- **Test 7 superato** (`test/mondo.test.ts`): posati 120 s su un pendio di 5° con vento forte, tutti e due gli elicotteri si spostano meno di 5 cm, senza tremolio.
- Misure nel cloud (fps esclusi, perché sarebbero falsi) sulle scene di `tools/foto.mjs`: da 91 a 194 disegni, da 0,48 a 1,1 milioni di triangoli per fotogramma, 340-375 MB di memoria grafica stimata; alla risoluzione massima (2) arriva a circa 400-410, sul limite di `PROMPT.md`: da non aumentare ancora. Con il riquadro del gancio acceso, un fotogramma su due arriva a 221 disegni e 1,24 milioni di triangoli (nella Fase 4 erano 230 disegni, e sull'iPad era fluido).
- Da scaricare: 44,3 MB prima di giocare (il limite è 45), altri 16 durante il menu.

### Difetti trovati e corretti prima di pubblicare

- **La memoria cresceva di circa 55 MB ogni volta che si preparava un programma nuovo** (cambio d'ora, riquadro del gancio): le immagini del terreno venivano ricreate. Ora si creano una volta sola e la memoria resta ferma. `fluido.mjs` ha due prove apposta, che con il codice vecchio falliscono.
- **Cambiare ora rifaceva tutti i programmi della scheda video**: stessa famiglia del difetto dei 2 fps. Ora ne rifà zero.
- Sul piazzale si arrivava a 210 disegni: ora 194.
- Il primo caricamento era salito a 47,7 MB: la mappa di usura del Seahawk e le immagini dei suoi piloti ora usano il formato leggero del Chinook (da 17,0 a 13,6 MB). Vernice, scritte e forme sono rimaste identiche byte per byte.
- `interfaccia.mjs` e `controller.mjs` eseguivano solo la prima delle parti chieste, in silenzio: ora le eseguono tutte e dicono quante prove sono riuscite.
- La strada dell'aeroporto passava sopra la recinzione e aveva un gomito davanti al cancello.
- **Oggetti ed elicotteri nascevano 6 cm dentro il cemento** e venivano spinti fuori: `sotto(x, 2000, z)` non trova nulla, perché guarda solo entro 400 m. Per posare qualcosa si usa `mondo.appoggio(x, z)` (test in `test/posa.test.ts`).
- Per quella spinta tutti i 30 oggetti della mappa ricalcolavano e ridisegnavano le cinghie nei primi secondi di ogni volo. Ora si svegliano solo quelli che si muovono davvero, e il calcolo di ogni imbracatura è 7 volte più veloce e si fa una volta per tipo di oggetto.
- Sul mare c'erano stelline verdi: erano i ciuffi d'erba "vuoti", con altezza zero ma larghezza intera.
- La schiuma sulla spiaggia, da vicino, sembrava neve: ora è a merletto. Sulla banchina i mucchi di reti sembravano cupole di plastica: ora sono rotoli di cima e cassette del pesce.

## Fase 6: cosa c'è

- **Un solo vento del rotore** (`src/physics/ventoRotore.ts`): lo leggono polvere, erba, acqua, bandiere, maniche a vento, persone e oggetti leggeri. Il Chinook ha due getti.
- **Polvere**: nel deserto il velo parte rasoterra, il bordo si arrotola e in 3-4 secondi avvolge l'elicottero (visibilità 15-20 m). Ogni terreno ha la sua: sabbia, terra, erba, bosco, neve, ghiaia; sull'asfalto quasi nulla. La nuvola ha volume, un lato in luce e uno in ombra, fa ombra a terra, e di notte il faro ci disegna il suo fascio. Restano segni a terra per 60 secondi.
- **Acqua**: cerchi, centro bianco, corona di spruzzi, arcobaleno con il sole alle spalle.
- **Ombre**: una tutta per elicottero, corda e carico, che si ammorbidisce salendo; il mondo ha le sue, a distanze diverse. Ombra delle pale, contatto scuro sotto le ruote.
- **Ora e meteo**: pannello dal menu, dalla pausa e dalla ruota del controller. Ora da 0 a 24, ferma o che scorre, e sei tempi: sereno, nuvoloso, pioggia, vento forte, nebbia, tempesta di sabbia (solo nel deserto). Notte con luna e stelle, abbastanza chiara da volare.
- **Elicottero**: si impolvera e si bagna, gocce sui vetri, aria calda e fumo agli scarichi, tremito leggero.
- Indirizzo: `?ora=20&meteo=pioggia`. `seed` cambia le raffiche del vento.
- Test 252 superati; prove con le dita 104 su 104, con il controller 163 (162 nel giro completo, l'ultima dopo aver corretto la prova, che premeva il tasto per meno di un fotogramma); WebGPU e WebGL2 uguali anche nella sabbia e sotto la pioggia.

### Difetti trovati e corretti prima di pubblicare

- **Righe dritte nella nuvola di sabbia**: tre forme su sedici leggevano fuori dall'immagine su metà sbuffo. Il numero della forma arrivava ai puntini con un errore minuscolo e andava arrotondato.
- **Al crepuscolo era più buio che a mezzanotte**: ora la luce cala in modo regolare.
- **Uscendo dal volo la polvere restava ferma a mezz'aria** nella vetrina, e dopo una ripartenza restava quella di prima.
- Le nuvole avevano i bordi "pettinati". Bulloni sospesi accanto al rotore del Seahawk a pale in movimento.
- La prova di 60 secondi misurava ancora particelle finte: ora misura la nuvola vera.

## Fase 7A: cosa c'è

- **Tutti i suoni sono calcolati**, nessuna registrazione: 37 KB in tutto. Un solo programma (`src/audio/processore.ts`) gira nel filo dell'audio dell'iPad, separato dal disegno, quindi il suono non scatta quando il gioco rallenta. Gli stessi calcoli girano nel cloud, dove si registrano e si misurano.
- **Elicottero a cinque strati** (pale, coda o secondo rotore, turbina, ingranaggi, vento), mossi da giri, sforzo, carico e velocità veri. Colpi delle pale come impulsi tra 80 e 400 Hz: 17,2 al secondo il Seahawk, 11,25 per rotore il Chinook (22,5 insieme, sfalsati). Schiocco doppio in virata e in discesa.
- **Spazio**: lato, distanza, Doppler, eco del terreno; da lontano restano solo i colpi bassi; in cabina è ovattato, con portellone o rampa aperti torna il rumore. A pale lente ogni soffio arriva quando si vede passare la pala.
- **Accensione e spegnimento**: ronzio elettrico e scintille, turbina che sale, prime pale lente, regime; allo spegnimento cala prima la turbina, poi le pale.
- **Oggetti**: corda che cigola, verricello, gancio, ruote, porte, urti di metallo, legno o sordi (anche quando si posa piano), tuffi, sabbia, pioggia e spruzzi sulla fusoliera.
- **Luoghi**: onde sulla riva e in mare aperto, gabbiani, vento e fischio in quota, paese con campana, porto con sirena, bosco, torrente, pioggia con tuoni, grilli di notte.
- **Avvisi** con un suono diverso ciascuno, che si ripete sempre più piano; mentre suonano l'elicottero si abbassa un poco. Nuovo: "Terreno davanti" e "Scendi troppo in fretta". **Radio** di torre e faro: frasi brevi scritte, con fruscio; aspettano se c'è un avviso più importante.
- **Volumi** separati (generale, elicottero, ambiente, avvisi) in Impostazioni → Suoni, con l'interruttore per suonare o no con l'iPad in silenzioso.
- **Pagina `?suoni=1`**, anche da Altro → Ascolta i suoni: ogni strato da solo, giri, sforzo, distanza, velocità, cabina, accensione, passaggio veloce, ogni effetto, avviso e luogo. Con le dita e con il controller.
- **Dopo una chiamata o un cambio di app** l'audio riparte da solo; se Safari dice che suona ma il tempo dell'audio è fermo, il gioco lo ricrea.

### Misure fuori dal tempo reale

Volume in LUFS (più vicino a zero = più forte). La colonna "iPad" toglie le note che i suoi altoparlanti non riproducono.

| Suono | Seahawk | da iPad | Chinook | da iPad |
|---|---|---|---|---|
| Fermo in volo, da fuori | −15,2 | −18,1 | −14,0 | −18,4 |
| Virata stretta | −13,3 | −15,4 | −12,0 | −15,4 |
| In cabina, porte chiuse | −20,4 | −25,1 | −17,4 | −24,9 |
| In cabina, porta o rampa aperta | −15,9 | −19,8 | −13,6 | −20,1 |
| A 500 m | −37,1 | −42,0 | −34,6 | −41,5 |

- Ritmo misurato sul suono registrato: 17,2 colpi al secondo il Seahawk, 11,2 per rotore il Chinook (22,5 insieme).
- Due voli veri registrati dall'accensione allo spegnimento (`--volo`), con cambi di telecamera, porte, corda e sgancio: nessuno scatto, picco massimo 0,79 e 0,85 su 1, il limitatore non entra mai. Entra solo se si accende tutto insieme, e anche lì il picco resta sotto 0,9.
- Avvisi tra −21 e −30 LUFS, con note tra 400 e 1.500 Hz, dove l'elicottero è più debole.
- Il calcolo del suono usa tra il 2 e il 25% di un processore del cloud mentre la macchina è occupata: sull'iPad va controllato a orecchio (se gracchia, è lui).

Controlli: 281 test superati; prove con le dita 147 su 147 e con il controller 178 su 178, un pezzo alla volta; WebGPU e WebGL2 uguali; `tools/fluido.mjs` a posto. Le due prove da 60 secondi vanno lanciate da sole: con altro in corso scadono.

### Difetti trovati e corretti prima di pubblicare

- Pioggia e risacca avevano troppo fruscio acuto, che dopo qualche minuto stanca: ora sopra i 6.500 Hz si spengono.
- Corda che cigola, tuono, urti sordi e ruote erano quasi muti dagli altoparlanti dell'iPad, che non riproducono le note più basse: energia spostata tra 100 e 400 Hz.
- Un carico posato piano non faceva nessun suono (si sentivano solo gli urti che danneggiano), e rimbalzando ne faceva sette di fila.
- L'avviso "Motori spenti" spariva proprio mentre si cadeva.
- "Giri bassi" suonava a ogni decollo a tutta leva del Seahawk, per un calo di mezzo secondo che è normale: ora avvisa solo se dura (`giriBassiPer`).
- All'inizio di ogni volo si sentivano una decina di colpi: erano gli oggetti della mappa che si assestavano di qualche centimetro.

## Fase 7B: cosa c'è

- **Menu nuovo**: a sinistra Volo libero, Missioni, Addestramento, Impostazioni, Comandi, Altro; l'elicottero scelto resta al centro.
- **Volo libero in una schermata**: elicottero, partenza, ora, meteo e mare, con il cielo che cambia mentre si sceglie.
- **Motore di missioni unico** (`src/missioni/motore.ts`): una missione è una lista di passi in `dati.ts`. Nove verbi: sali, raggiungi, hovering, fermo, gira, aggancia, consegna, recupera, atterra.
- **Le missioni preparano da sole** luogo, ora, meteo, vento, mare, oggetti e persone. Alla fine il mondo torna com'era, compresi gli oggetti spostati in Volo libero.
- **Obiettivo**: una frase, un aiuto che cambia con ciò che si sta facendo (diverso per dita e controller), freccia e distanza, tacca sulla bussola, cerchio e colonna di luce nel mondo (un disegno solo), segno sulla mappa. Vicino al punto dove posarsi la telecamera sale e guarda in basso, così il cerchio non sparisce sotto l'elicottero.
- **Punti di controllo** a ogni passo, "Riprova da capo" immediato, introduzione di due righe che si salta con un tocco o con A.
- **Stelle** per tempo, precisione e delicatezza, con il perché di ogni voto e un consiglio. Record salvati.
- **Addestramento in cinque lezioni**: decollo, traslazione, hovering, gancio, isolotto. Il pilota automatico le finisce in 17-61 secondi l'una.
- **Missioni**: Primo volo, Posta per il faro, Uomo in mare. In quest'ultima tre persone col giubbotto galleggiano sulle onde vere, e salgono col verricello una alla volta.
- Indirizzo: `?missione=uomo-in-mare` parte dall'introduzione di quella missione.

### Prove

- **`node tools/missioni.mjs`**: un pilota automatico muove davvero le leve sullo schermo o un controller finto, leggendo solo l'obiettivo e gli strumenti, e finisce lezioni e missioni con dita e controller, in Assistita e (le missioni) in Realistica.
- **Casi brutti**: carico perso in mare e a terra, incidente (anche con una persona sul cavo e subito dopo l'arrivo), carburante finito, pausa a metà, uscita e ritorno, persona lasciata in mare. Nessuno blocca la missione.

- Esiti: missioni 48 controlli su 48; test veloci 299 superati, 1 saltato; prove con le dita e con il controller tutte riuscite; WebGPU e WebGL2 uguali (differenze tra 0,47 e 1,51 su 255); `tools/fluido.mjs` a posto anche in missione: con il segnale e le persone in mare non si ricostruisce nulla.

### Difetti trovati giocando e corretti

- **Hovering in Realistica faceva cadere l'elicottero**: scendeva a 4 m/s mentre frenava e finiva nell'anello di vortice, che è vero ma dal pilota automatico non ci si aspetta. Ora scende più piano e se ne tira fuori.
- **Una cassa appena sganciata si riagganciava mentre cadeva.** Ora ciò che precipita non si riprende.
- **Il cerchio dove posarsi spariva** sotto l'elicottero negli ultimi metri.
- **La colonna dell'obiettivo da lontano quasi non si vedeva**: ora è più larga.
- **Sulla bussola due triangoli uguali** (prua e obiettivo): la prua ora è bianca.
- Il cartellino "Persona da soccorrere" copriva il naufrago; alcune frasi andavano su due righe; il voto diceva "Perfetto" anche con una stella in meno.
- In Volo libero il meteo cambiava troppo piano per vederlo mentre si sceglie.

### Dopo la prova dell'utente

- Le lezioni si capiscono da sole; "Uomo in mare" va bene; "Posta per il faro" al primo tentativo: 2, 3 e 1 stella.
- **Il riquadro del gancio era nero in quota** (segnalato dall'utente; c'era già prima della 7B). Terreno, mare e alberi venivano preparati solo per ciò che vede la telecamera grande, più una zona attorno: 140 m a terra e 60 sul mare. Più in alto il suolo sotto l'elicottero restava fuori: sul mare a 150 m il riquadro era nero al 99%. Ora la vista dal gancio si punta prima, e si prepara anche ciò che guarda lei.
- Nero anche sul **bordo della mappa**, perché il riquadro saltava sempre il terreno lontano: ora lo disegna quando serve.
- Costo: uguale in basso, fino a circa l'8% di triangoli in più in quota. Nuovi controlli: `test/riquadri.test.ts`, tre luoghi in `interfaccia.mjs corda` (con la versione vecchia falliscono tutti e tre) e il bordo della mappa in `fluido.mjs`.

## Fase 7C: cosa c'è

- **Cinque missioni nuove**, ognuna con la sua difficoltà. *Il porto*: due container, il primo in un cerchio molto stretto (precisione). *Rifugio*: viveri a 850 metri col vento forte, con Seahawk o Chinook a scelta. *Tempesta di sabbia*: un fuoristrada da trovare quasi alla cieca seguendo la voce alla radio. *La strada bloccata*: due massi tra le pareti della gola. *Fratello maggiore*: il Seahawk guasto, sei tonnellate, dall'isolotto all'aeroporto appeso al Chinook. Tutte si possono iniziare da subito.
- **Accorciate**: al porto i container sono due invece di tre, uno sul piazzale del porto e uno all'aeroporto (con tre il pilota automatico ci metteva quasi sette minuti, e i viaggi erano uguali); al Rifugio si finisce alla consegna, senza la discesa a valle.
- **Eventi che danno vita**: il tempo cambia a metà (pioggia e vento salendo al rifugio, sabbia nel deserto, sera sull'isolotto); la radio reagisce a ciò che succede (incidente, urto del carico, corda che dondola, arrivo sul cerchio) e ognuno ha il suo nome; persone che salutano a terra, in missione e in Volo libero.
- **Scritte in volo**: una alla volta (pericolo, poi messaggio, poi radio, poi consiglio), tutte sotto le 56 lettere, fondo più scuro e contorno alle cifre per la sabbia chiara. Mentre qualcuno parla l'aiuto dell'obiettivo si fa da parte.
- **Salvataggio**: stelle, record, impostazioni, controller e oggetti si salvano da soli. In Impostazioni → Salvataggio *Esporta* fa un file con somma di controllo e *Importa* lo rilegge: se è estraneo, tagliato, modificato o di una versione più nuova lo rifiuta e dice perché. Di stelle e record resta sempre il migliore.
- **Planata in Assistita** (chiesta dall'utente): se i motori si spengono in volo l'elicottero tiene i giri, scende planando e richiama da solo vicino a terra. Prove in `test/planata.test.ts`.

### Prove

- **Pilota automatico** (`node tools/missioni.mjs`): finisce tutte le 5 lezioni e le 8 missioni con le dita e col controller in Assistita, e le 8 missioni con dita e controller anche in Realistica. Nell'ultimo giro nessun incidente. Missioni nuove in Assistita: da 3 minuti (gola, rifugio) a 5 e mezzo (porto).
- **Casi brutti**: container sbagliato, container in mare, Seahawk caduto, incidente nel maltempo, uscita dalla tempesta e rientro, oltre a quelli della 7B (carico perso, carburante finito, pausa, uscita e ritorno, persona lasciata in mare). Nessuna missione si blocca.
- **Dita** 181 controlli, **controller** 196, tutti superati (`interfaccia` e `controller` completi); test veloci 350 superati, 1 saltato.
- **`tools/fluido.mjs`**: zero ricostruzioni, anche con la gente sul piazzale e col Seahawk appeso. Disegni nelle missioni: 59-94.
- **WebGPU e WebGL2** uguali: differenze tra 0,47 e 1,51 su 255.

### Difetti trovati giocando e corretti

1. **Gli elicotteri restavano color sabbia nelle missioni dopo la tempesta**: la polvere non si azzerava. Ora ogni missione comincia, e finisce, con gli elicotteri puliti.
2. **In fondo al molo il cerchio attorno al container non si vedeva**: finiva al livello del mare, sotto il cemento, perché l'appoggio si cercava partendo dal fondale. Corretto in `MondoFisico.appoggio`, vale per tutto ciò che si posa su un molo.
3. **Al Rifugio, sotto la pioggia, i monti erano quasi neri** contro un cielo chiaro. Ora con la pioggia la luce diffusa conta di più (`cielo.occhioPioggia`), come fa l'occhio.
4. **Obiettivi e messaggi troppo lunghi** andavano a capo e coprivano la vista: accorciati, e il riquadro è un po' più largo.
5. **La potenza mostrava "-0%"** scendendo veloci.

Rigiocando si sono visti anche questi, corretti:

- **Al porto la freccia per uscire portava dritti contro la prima gru.** Ora si esce a nord delle gru, e il cerchio sul piazzale è più lontano da loro.
- **Sulla bussola "300" sembrava "600"**: una lineetta bianca sotto il triangolo dell'obiettivo cadeva sulla prima cifra.
- **Rifugio**: l'elenco diceva 40 km/h di vento e in cima ce ne sono più di 80. Ora l'introduzione lo dice.
- **Tempi per tre stelle** allargati a rifugio, gola e Seahawk appeso: li sfiorava perfino il pilota automatico.

Altri, trovati dal pilota automatico: il Chinook misurava l'altezza dal Seahawk appeso invece che dal suolo; le consegne all'aeroporto passavano contro la torre; la rotta del Seahawk appeso sfiorava le gru.

## Richieste dell'utente da ricordare

- Il suo controller è un Xbox Bluetooth. Il gioco deve essere giocabile al 100% da lì, nessuna azione esclusa.
- iPad dell'utente: Air M2, iPadOS 27.2.1.

## Misure vere sull'iPad con gli effetti (Air M2, 24 dicembre 2026, versione 8aaf732)

Safari 27.2, WebGPU, 1024×1366, densità 2.

| Scena | fps medi | fps minimi | Processore | Grafica | Triangoli | Disegni | Memoria |
|---|---|---|---|---|---|---|---|
| Volo basso sui campi, 1,5 | 60 | 45 | 2,7 ms | 13,2 ms | 675.699 | 86 | 372 MB |
| Corda calata e vista dal gancio, 1,5 | 60 | 46 | 3,3 | 12,7 | 1.303.851 | 190 | 377 |
| Due elicotteri, 1,5 | 60 | 47 | 2,8 | 14,4 | 964.961 | 180 | 377 |
| Seahawk da vicino, 2,0 | 60 | 59 | 3,8 | 14,4 | 987.691 | 193 | 406 |
| Volo sul porto, 1,5 | 60 | 53 | 2,6 | 13,4 | 558.495 | 102 | 380 |
| Chinook nella nuvola di sabbia, 1,5 | 60 | 51 | 2,4 | 16,6 | 675.091 | 111 | 380 |

Tutte le medie sono a 60. Il punto debole era la nuvola di sabbia, che riempiva da sola tutto il tempo disponibile: è stata alleggerita di circa il 40% (meno sbuffi e meno passi, differenza invisibile nelle foto). Il guadagno vero si vedrà nella prossima prova sull'iPad.

## Misure vere sull'iPad con il mondo (Air M2, 24 dicembre 2026, versione 6c539a3)

| Scena della prova | fps medi | fps minimi | Processore | Grafica | Triangoli | Disegni | Memoria |
|---|---|---|---|---|---|---|---|
| Volo basso sui campi, risoluzione 1,5 | 60 | 52 | 2,6 ms | 10,9 ms | 650.099 | 106 | 358 MB |
| Corda calata e vista dal gancio, 1,5 | 60 | 57 | 3,0 ms | 11,8 ms | 1.176.397 | 176 | 363 MB |
| Due elicotteri, 1,5 | 60 | 54 | 2,8 ms | 12,2 ms | 927.524 | 181 | 363 MB |
| Seahawk da vicino, 2,0 | 60 | 49 | 4,1 ms | 12,7 ms | 955.271 | 181 | 381 MB |
| Volo sul porto, 1,5 | 60 | 57 | 2,5 ms | 12,9 ms | 539.795 | 124 | 366 MB |
| 10.000 particelle, 1,5 | 60 | 54 | 3,7 ms | 13,5 ms | 966.038 | 170 | 366 MB |

Schermo di 1024 × 1366 punti, densità 2, Safari 27.2, WebGPU. La prova è stata fatta con l'iPad in verticale. Il porto è la scena che costa di più in rapporto a ciò che mostra: pochi triangoli, molta acqua. Il conto lo fanno i puntini, non i triangoli.

## Misure vere sull'iPad, prima del mondo (Air M2, 23 dicembre 2026, versione a8d7b11)

| Scena della prova | fps medi | fps minimi | Grafica | Triangoli | Disegni |
|---|---|---|---|---|---|
| Volo basso sui campi | 60 | 55 | 10,3 ms | 195.472 | 108 |
| Due elicotteri | 60 | 56 | 13,2 ms | 305.250 | 194 |
| Seahawk da vicino, risoluzione 2 | 60 | 59 | 12,1 ms | 331.059 | 167 |
| 32 elicotteri | 60 | 58 | 14,4 ms | 2.765.404 | 388 |
| 10.000 particelle | 60 | 56 | 14,8 ms | 341.774 | 146 |
| 30.000 particelle | **30** | **14** | 33,3 ms | 268.793 | 144 |

Memoria grafica 230-254 MB, WebGPU attivo, nessun errore. Per i 60 fps ogni fotogramma deve stare sotto i 16,7 ms.

- **I triangoli costano poco**: 2,7 milioni reggono i 60 fps. C'è spazio per i dettagli del Chinook (Fase 3).
- **Le trasparenze sovrapposte costano molto**: le 30.000 particelle di prova ridipingono lo schermo circa 100 volte a fotogramma (stima), le 10.000 circa 35. È il limite previsto da `PROMPT.md` §12.3.
- **Per la polvere del rotore (Fase 6)**: poche nuvole grandi, disegnate a metà risoluzione, e numero che cala da solo se l'iPad fatica. Restare ben sotto il costo della scena da 10.000, che da sola è già vicina al limite.

## Problemi aperti

Sono in "Per chi continua dopo la Fase 8".

## Decisioni

- **Leva sinistra in verticale**: in *Realistica* è il collettivo e resta dove la si lascia, come chiede `PROMPT.md`. In *Assistita* torna al centro e la quota si mantiene da sola: è più facile con i pollici.
- **Mappa anticipata dalla Fase 7 alla 5**: in 10 km senza mappa non si trovano le zone nuove, e la prova sull'iPad sarebbe stata un lungo volo alla cieca.
- **La tempesta di sabbia sta solo nel deserto**: altrove l'aria è velata ma si vola.
- **Corda in due parti**: una fisica semplice (due estremi, una molla) che muove elicottero e carico, e una di 32 punti solo per l'aspetto. Così la corda non trema e non esplode mai.
- **Calata con un tocco solo**: *Gancio* fa scendere la corda da solo fin quasi a terra, al massimo 15 m; il resto si cala con la freccia.
- **Il caccia è solo un oggetto parcheggiato**: niente combattimento.
- **Ora e meteo non sono più una voce del menu iniziale**: stanno in Volo libero, con tutto il resto. In volo il pannello c'è ancora.
- **Un incidente in missione non fa ricominciare**: si riparte in aria dall'ultimo passo fatto, col pieno. Costa le stelle della delicatezza.

- **Parti riconosciute da posizione e forma**, non dai nomi: nei file i nomi non sono utili. Le regole stanno in `tools/parti.mjs`.
- **Texture in KTX2** per il Seahawk, con tre livelli di dettaglio. Dalla Fase 3 anche per il Chinook.
- **La mappa di usura e ombre di contatto si calcola in Blender** e si riusa finché la forma non cambia: la preparazione passa da due minuti a 15 secondi.
- **Finestre cercate solo nella pelle esterna**: la plancia sfiora il parabrezza e veniva scambiata per la cornice.
- **Curva colori ACES** al posto di AgX: con AgX la scena delle 17:30 era grigia e piatta.
- **Rapier caricato solo quando serve**: la pagina si apre prima.
- **Test di fisica di `PROMPT.md` §18**: 1 e 2 con il volo (Fase 1), 6 con il Chinook (Fase 3, superato), 3, 4, 5 e 8 con corda e carichi (Fase 4, superati), 7 con il terreno vero (Fase 5, superato).
- **Scene di controllo A-H**: in `tools/foto.mjs` ci sono A, B, C, D, G e H (`controllo_a` e così via), E a tre altezze (`controllo_e2`, `_e20`, `_e100`) e F (`volo_abitacolo`, `volo_abitacolo_ch47`).
