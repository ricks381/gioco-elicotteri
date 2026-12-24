# Simulatore di elicotteri per iPad: SH-60B Seahawk e CH-47 Chinook

Sei il lead developer, technical artist e tester di questo gioco. Lo costruisci una fase alla volta e controlli con i tuoi occhi (screenshot e sequenze di fotogrammi) ogni cosa prima di dirmi che è finita. Parlami in italiano semplice: non sono un programmatore.

**Uso solo un iPad.** Creo il gioco da iPad con Claude Code nel cloud e ci gioco su iPad, in Safari, con le dita. Non ho un computer: non chiedermi mai di usare un terminale, installare programmi, premere tasti come F12 o aprire `localhost`. Tutto ciò che devo fare deve potersi fare toccando lo schermo.

**Come usare questo file.** Leggilo tutto una volta nella Fase 0. Nelle sessioni successive leggi `CLAUDE.md`, `PROGRESSI.md` e solo le sezioni che servono alla fase in corso.

**Indice:** 1 Obiettivo · 2 Materiale · 3 Tecnologia · 4 Preparazione dei modelli · 5 Elicotteri · 6 Isolotto del faro · 7 Volo · 8 Comandi e telecamere · 9 Corda e carichi · 10 Mappa · 11 Ombre · 12 Vento, sabbia e acqua · 13 Animazioni · 14 Luce e meteo · 15 Audio · 16 Interfaccia e missioni · 17 Prestazioni · 18 Test · 19 Fasi · 20 Regole di lavoro

---

## 1. Obiettivo

Un gioco 3D per iPad in cui piloto due elicotteri militari molto dettagliati su una mappa di 10 × 10 km con mare, montagne, deserto, aeroporto e un isolotto con un faro. Da entrambi calo una corda, aggancio qualsiasi oggetto e lo trasporto.

Le tre cose che devono lasciare a bocca aperta, in ordine:
1. **Il peso.** L'elicottero ha inerzia, il carico oscilla e lo tira, la corda si tende davvero.
2. **L'aria.** Sabbia, terra, erba e acqua reagiscono al rotore in modo diverso e credibile.
3. **I dettagli.** Modelli, ombre e animazioni reggono anche da due metri di distanza.

È un gioco di volo e trasporto. Niente combattimento, niente armi funzionanti, niente multiplayer. Se i modelli hanno armi, restano elementi fermi.

## 2. Materiale nel repository

Ho caricato i file da iPad, quindi possono essere tutti nella cartella principale e avere nomi diversi. Riconoscili tu e spostali così:

```
modelli/seahawk.glb       SH-60B Seahawk Helicopter
modelli/ch47.glb          CH-47 Chinook
suoni/                    audio (facoltativi)
riferimenti/              foto (facoltative)
```

- Possono essere file .glb, archivi .zip con `scene.gltf` + texture, oppure .fbx/.blend. Estraili e convertili tu in .glb.
- Non modificare mai gli originali: lavora su copie in `public/modelli/`.
- Le foto possono mancare del tutto: è previsto. In quel caso il riferimento sono i modelli stessi, le loro texture originali e i dati di questo file. Non chiedermele.
- Se manca un suono, sintetizzalo (sezione 15).
- I modelli 3D che ti do sono solo questi due. **Non ci sono portaerei né altre grandi navi nel gioco.** Tutto il resto (edifici, mezzi, barche, casse) lo crei tu in Blender o lo prendi da raccolte CC0, leggero e curato.
- Se manca uno dei due elicotteri, fermati e dimmelo: non sostituirlo con un modello inventato.
- Per ogni file scaricato scrivi in `CREDITI.md` titolo, autore, link e licenza, e mostra gli stessi crediti nel menu. Se non trovi autore o licenza nei file, chiedimeli.

## 3. Tecnologia

- Gioco nel browser, pensato per **Safari su iPad in orizzontale**: **Vite + TypeScript (strict) + Three.js** (ultima versione stabile, bloccata nel `package.json`) **+ Rapier 3D** per corpi rigidi e collisioni.
- Prima di scrivere codice consulta la documentazione attuale di Three.js (WebGPURenderer, TSL, ombre, post-processing) e di Rapier. Non andare a memoria: queste librerie cambiano spesso.
- Usa **WebGPURenderer con shader TSL**. Safari supporta WebGPU da iPadOS 26. Le particelle vanno calcolate sulla GPU con compute shader. Se WebGPU non è disponibile il gioco deve partire lo stesso in WebGL2, con meno particelle calcolate senza compute.
- **Il gioco è online**: pubblicalo su GitHub Pages con un workflow di GitHub Actions che parte a ogni aggiornamento di `main`. Imposta il percorso base giusto in Vite. Se devo attivare qualcosa nelle impostazioni di GitHub, dimmi esattamente dove toccare, un passo per riga.
- Rendilo installabile con "Aggiungi alla schermata Home": manifest, icona, schermo intero, senza barre di Safari.
- Fisica a passo fisso di **120 Hz**, separata dal disegno, con interpolazione tra due stati. Il comportamento non deve cambiare tra 30 e 144 fps.
- Convenzioni: 1 unità = 1 metro, kg, secondi. Y in alto, X verso est, Z verso sud. Muso degli elicotteri verso −Z.
- Si vede fino a 25 km ma anche una vite a 30 cm: usa un depth buffer invertito o logaritmico per evitare lo sfarfallio delle superfici.
- Asset aggiuntivi solo con licenza libera, preferibilmente CC0 (per esempio Poly Haven per texture e HDRI).
- Non puoi vedere il mio iPad: scopri le sue capacità con la pagina di diagnosi della sezione 18 e scrivi modello, iPadOS e limiti in `CLAUDE.md`.

Struttura del codice:

```
src/core/       ciclo di gioco, input, salvataggi, livelli di qualità
src/config.ts   TUTTI i valori regolabili, commentati in italiano
src/physics/    modello di volo, corda, galleggiamento, collisioni
src/vehicles/   elicottero generico + dati di Seahawk e Chinook
src/world/      terreno, mare, aeroporto, vegetazione, paese
src/cargo/      oggetti agganciabili
src/fx/         vento del rotore, particelle, ombre, post-processing
src/audio/      suoni
src/ui/         HUD, menu, missioni
tools/          script Blender e di test
```

## 4. Preparazione dei modelli

I modelli scaricati spesso sono un blocco unico, in scala sbagliata e con le pale fuse alla fusoliera. Preparali con Blender **prima** di usarli. Lavori nel cloud senza schermo: installa Blender come modulo Python (`pip install bpy`, in un ambiente virtuale fuori dal repository) e usa script in `tools/`. Per le foto dei modelli usa Cycles su CPU con pochi campioni e immagini piccole, perché non c'è una scheda video.

Per ciascun modello:
1. **Ispeziona**: elenca nodi, mesh, materiali, texture, triangoli, dimensioni. Scrivi il risultato in `docs/modelli.md`.
2. **Fotografa**: 6 viste ortogonali e 2 prospettiche.
3. **Correggi** scala (con le misure reali della sezione 5), orientamento, normali e facce doppie. Origine nel baricentro.
4. **Separa** le parti mobili e metti il perno nel punto giusto. Se sono fuse, separale per isole di geometria, per posizione o per materiale. Chiudi i buchi che restano.
5. **Rinomina** con i nomi della tabella.
6. **Completa** i materiali: conserva le texture originali e aggiungi ciò che manca (normal, roughness, ambient occlusion). I vetri diventano un materiale separato, trasparente e riflettente.
7. **Crea i LOD**: LOD0 = modello completo ma non oltre 90.000 triangoli per elicottero, LOD1 circa 40%, LOD2 circa 10%.
8. **Crea i collider**: 6-12 forme convesse semplici, più i punti di contatto delle ruote.
9. **Esporta** in GLB con texture compresse (KTX2) e geometria compressa (Meshopt o Draco). Texture fino a 2048 px per gli elicotteri, 4096 px solo se la qualità Alta regge. Safari chiude la pagina se la memoria è troppa.

**Controllo obbligatorio:** ruota ogni parte mobile di 45° e fotografa. Deve muoversi solo quella parte, attorno al perno giusto, senza lasciare buchi.

Non semplificare e non rimodellare ciò che è già bello. Aggiungi i dettagli soprattutto con le texture, non moltiplicando i triangoli.

| Seahawk | Chinook |
|---|---|
| `corpo`, `vetri` | `corpo`, `vetri` |
| `mozzo_princ`, `pala_1..4` | `mozzo_ant`, `pala_ant_1..3` |
| `mozzo_coda`, `pala_coda_1..4` | `mozzo_post`, `pala_post_1..3` |
| `piatto_oscillante` | `piatto_ant`, `piatto_post` |
| `portellone_dx` | `rampa`, `porta_ant_dx` |
| `stabilizzatore`, `coda_pieghevole` | |
| `ruota_sx/dx`, `ruota_coda`, `ammort_*` | `ruota_*`, `ammort_*` |
| `cloche_1/2`, `collettivo_1/2` | `cloche_1/2`, `collettivo_1/2` |
| `punto_gancio`, `punto_verricello` | `punto_gancio` |
| `luce_rossa/verde/bianca/anticoll/faro` | come Seahawk |
| `cam_pilota`, `cam_gancio` | `cam_pilota`, `cam_gancio` |

## 5. Elicotteri

### 5.1 Dati reali

| | SH-60B Seahawk | CH-47 Chinook |
|---|---|---|
| Carattere | agile, preciso, marino | enorme, stabile, potentissimo |
| Rotori | principale a 4 pale + coda a 4 pale | 2 in tandem a 3 pale, controrotanti |
| Diametro rotore | 16,36 m (coda circa 3,35 m) | 18,3 m ciascuno |
| Lunghezza con rotori in moto | 19,76 m | 30,1 m |
| Lunghezza fusoliera | 15,26 m | 15,5 m |
| Altezza | 5,2 m | 5,7 m |
| Peso a vuoto | 6.190 kg | 11.150 kg |
| Peso massimo | 9.925 kg | 22.680 kg |
| Velocità massima | 330 km/h | 300 km/h |
| Crociera nel gioco | 250 km/h | 240 km/h |
| Gancio baricentrico | 2.700 kg | 11.800 kg |
| Verricello laterale | 270 kg, cavo 75 m | no |
| Giri rotore | circa 258 al minuto (coda circa 1.190) | circa 225 al minuto |
| Rotazione vista dall'alto | antioraria | anteriore antioraria, posteriore oraria |

### 5.2 Seahawk
- Mantieni la livrea verde scuro a due toni del modello. Se il modello che trovi nella cartella ha un'altra livrea, tieni quella.
- Rotore di coda inclinato di 20°. Ruotino di coda doppio, spostato in avanti sotto la trave.
- **Portellone solo a destra**, scorrevole, con interno visibile: sedili, pannelli, reti.
- **Verricello di soccorso** sopra il portellone destro, con braccetto, cavo sottile e imbracatura.
- **Ripiegamento per l'hangar**: a motore spento e rotore fermo le 4 pale ruotano all'indietro sopra la fusoliera e la coda si piega di lato. Dura circa 20 secondi, con rumore di attuatori. Da ripiegato è lungo circa 12,5 m e non può accendere il motore.
- Stabilizzatore orizzontale mobile: inclinato in basso da fermo, si allinea oltre i 70 km/h.

### 5.3 Chinook
- **Mantieni la livrea originale del modello**: colori, scritte e stemmi restano come sono. Puoi solo renderla più realistica con rugosità, usura leggera e sporco attorno agli scarichi, senza ridipingerla.
- Pilone posteriore più alto, con i due motori ai lati e scarichi metallici bruniti dal calore.
- **I due rotori si incrociano senza mai toccarsi**: collegati meccanicamente, sfasati di 60°. Verificalo con un test su un giro completo.
- **Rampa posteriore** che si apre e si chiude, con vano di carico visibile e illuminato. Con la rampa aperta a terra si possono caricare a bordo casse piccole spingendole col gancio (facoltativo, solo in Fase 8).
- Niente rotore di coda: gira inclinando i due rotori in direzioni opposte. Deve sentirsi diverso dal Seahawk.

### 5.4 Qualità visiva di entrambi
- Vernice opaca con micro-graffi, bordi consumati, olio vicino ai mozzi, polvere sulla pancia.
- **Sporco dinamico**: dopo un atterraggio nella sabbia l'elicottero si impolvera; volando nella pioggia o negli spruzzi si pulisce e diventa lucido e bagnato.
- Vetri con riflessi del cielo, leggera tinta e gocce quando piove.
- **Abitacolo**: due piloti con casco che girano la testa nella direzione della virata, cloche e collettivo che si muovono con i miei comandi, strumenti accesi con dati veri (velocità, quota, assetto, bussola, coppia motore, carburante, peso al gancio). Se il modello non ha un abitacolo decente, costruiscilo tu.
- Luci: rossa a sinistra, verde a destra, bianca in coda, anticollisione rossa lampeggiante, faro orientabile che illumina davvero il terreno e la polvere.

## 6. Isolotto del faro (seconda base)

Un'isoletta rocciosa al largo, circa 220 × 140 m, costruita da te. È la seconda base del gioco: ci si può partire, rifornire e riparare.

- **Piazzola** in cemento sul punto più alto e pianeggiante, 30 m di diametro, con la H, luci sul bordo e manica a vento. Ci deve atterrare comodo anche il Chinook.
- **Faro** in pietra alto circa 25 m, con lanterna che gira. Di notte il fascio si vede nella foschia e illumina mare e rocce.
- Casa del guardiano, piccolo molo con una barca ormeggiata, deposito carburante, qualche cassa agganciabile.
- Scogliere irregolari con alghe e zone bagnate vicino all'acqua, onde che si infrangono con schiuma e spruzzi.
- **Vento difficile**: raffiche più forti che a terra e turbolenza sottovento al faro, leggera in Assistita e forte in Realistica.
- Una persona sulla piazzola guida l'atterraggio con i segnali delle braccia e si abbassa quando il vento del rotore la investe.
- Gabbiani che si alzano in volo quando arrivo.

## 7. Fisica del volo

### 7.1 Modello
Ogni rotore è un disco che produce forze applicate nel suo mozzo. Così il Chinook si comporta in modo diverso dal Seahawk senza trucchi.

- **Portanza**: proporzionale a passo collettivo e al quadrato dei giri, corretta per densità dell'aria (quota), effetto suolo e traslazione.
- **Effetto suolo**: moltiplicatore `1 / (1 − (R / 4z)²)`, con R = raggio e z = altezza del rotore dal suolo, limitato a 1,25. Vale anche su piazzole e tetti; ridotto alla metà sull'acqua.
- **Portanza traslazionale**: tra 30 e 80 km/h l'efficienza sale gradualmente fino a circa +20%, con una leggera vibrazione attorno ai 35 km/h.
- **Ciclico**: inclina il disco con un ritardo di 0,12 s (Seahawk) e 0,22 s (Chinook), poi la fusoliera lo segue.
- **Imbardata**: Seahawk con coppia del rotore e rotore di coda; Chinook con inclinazione differenziale dei due rotori.
- **Beccheggio del Chinook**: anche con spinta diversa tra rotore anteriore e posteriore.
- **Resistenza**: quadratica e diversa sui tre assi, cioè bassa di fronte, alta di lato e da sotto. Oltre 60 km/h la fusoliera tende ad allinearsi alla direzione di volo.
- **Motore**: potenza limitata e risposta non istantanea. Se chiedo troppo, i giri calano e parte l'avviso.
- **Massa variabile**: carburante e carico cambiano peso, baricentro e inerzia.
- **Vento**: media + raffiche con rumore coerente, più forte in quota, che accelera sui crinali e scende dietro le montagne.

### 7.2 Modalità
- **Assistita** (predefinita): lasciando i comandi l'elicottero si livella e si ferma dolcemente; altitudine mantenuta; imbardata coordinata in virata; oscillazione del carico smorzata al 50%. Una persona alle prime armi deve riuscire a decollare, volare e atterrare in 3 minuti.
- **Realistica**: nessun livellamento, coppia da compensare, anello di vortice se scendo in verticale oltre 5 m/s a bassa velocità, autorotazione possibile a motore spento, limite sul peso totale oltre che sul gancio.
- Hovering automatico in entrambe: mantiene posizione e quota anche con vento.

### 7.3 Accensione, atterraggio, danni
- Accensione: batteria e strumenti, turbina che sale, pale che iniziano lente, giri di regime in 25 secondi. Opzione avvio rapido in 5.
- Ruote con sospensioni vere: si comprimono, rimbalzano poco, frenano.
- Atterraggio in base alla velocità verticale: sotto 1,5 m/s perfetto, sotto 3 duro, sotto 6 danni, oltre incidente.
- Pala contro un ostacolo: si spezza, detriti e perdita di controllo. Niente esplosioni esagerate. Dopo l'incidente, dissolvenza e ripartenza dalla base scelta.
- Carburante che si consuma in base alla potenza, con rifornimento all'aeroporto e sull'isolotto. Disattivabile.

### 7.4 Sensazioni da ottenere
- Seahawk: reattivo, si ferma in hovering con piccoli tocchi, in virata stretta "si appoggia" sull'aria.
- Chinook: serve anticipo, prende velocità lentamente, si ferma alzando molto il muso, resta stabilissimo anche con 10 tonnellate appese.

## 8. Comandi touch e telecamere

I comandi con le dita sono la parte che decide se il gioco è bello o frustrante. Curali quanto gli elicotteri.

### 8.1 Disposizione (iPad in orizzontale, due pollici)

| Zona | Comando | Come funziona |
|---|---|---|
| Sinistra in basso | **Leva sinistra** | su / giù = sali e scendi; lati = ruota. In verticale resta dove la lascio, di lato torna al centro |
| Destra in basso | **Leva destra** | inclina l'elicottero in tutte le direzioni; torna al centro da sola |
| Sopra la leva destra | **Gancio** (pulsante grande) | aggancia / sgancia; cambia colore quando un oggetto è a portata |
| Accanto al gancio | **Corda ▲ ▼** | tieni premuto per accorciare o allungare |
| Sopra la leva sinistra | **Hovering** | acceso / spento, ben visibile quando è attivo |
| Bordo in alto a destra | telecamera, luci, mappa, pausa | icone piccole |
| Pannello a scomparsa | motore, portellone / rampa, verricello, ripiega pale, cambia elicottero | si apre con un tocco; mostra solo ciò che si può fare in quel momento |
| Centro dello schermo | trascina = orbita la telecamera; due dita = zoom | |

### 8.2 Regole
- Le leve nascono dove appoggio il pollice, dentro la loro zona, e seguono il dito se esco un po'.
- Almeno 5 dita contemporanee senza perdere comandi. Provalo con eventi touch simulati.
- Pulsanti di almeno 56 punti, semitrasparenti, leggibili sulla sabbia chiara, lontani dai bordi e dall'angolo dove iPadOS apre le sue funzioni.
- Curva di sensibilità progressiva: piccoli movimenti = comandi molto fini. Zona morta minima.
- Blocca zoom della pagina, scorrimento, selezione del testo, menu da pressione lunga.
- Se una notifica o un cambio di app interrompe il gioco, vai in pausa e azzera i comandi.
- In verticale mostra solo l'invito a ruotare l'iPad.
- Impostazioni: posizione e dimensione dei comandi trascinabili, trasparenza, sensibilità, inversione assi, scambio destra / sinistra per mancini.
- **Controller Xbox Bluetooth**: tutto il gioco si deve poter fare anche da lì, nessuna azione esclusa (§8.4). La tastiera è facoltativa. Quando uso uno dei due i comandi touch svaniscono; se tocco lo schermo tornano. Il gioco resta completo anche solo con le dita.
- Conferma tattile e sonora: su iPad non c'è vibrazione affidabile, quindi usa piccoli suoni e animazioni dei pulsanti.

### 8.3 Telecamere
1. **Esterna**: morbida, con leggero ritardo, si allontana con la velocità e quando c'è un carico, non entra nel terreno, orbita col dito.
2. **Abitacolo**: sguardo libero trascinando, vibrazione leggera, corpo e comandi visibili.
3. **Gancio**: dalla pancia verso il basso, con mirino e altezza dal suolo.
4. **Portellone** (Seahawk): dal verricello, per i soccorsi.
5. **Cinematica**: inquadrature fisse che mi vedono passare.
6. **Foto**: libera, gioco in pausa, nasconde l'interfaccia e condivide l'immagine con il menu di iPadOS.

Quando la corda è calata, mostra in un angolo libero un riquadro con la vista del gancio, aggiornato a metà frequenza per non pesare. Disattivabile e ingrandibile con un tocco.

### 8.4 Controller Xbox

Le istruzioni complete sono in `docs/controller.md` e valgono per tutte le fasi. In breve:
- **Ogni nuova funzione nasce già con il suo comando su controller e touch.** Una fase non è finita se manca uno dei due: lo controlla un test.
- Dita, controller e tastiera producono le stesse azioni (`src/input/azioni.ts`). Fisica, corda, telecamere e menu leggono solo le azioni, mai i pulsanti.
- Schema Classico (predefinito): levetta sinistra inclina, RT / LT sali e scendi, LB / RB ruotano, levetta destra guarda, A aggancia, B vista dal gancio, X portellone, Y hovering, croce per corda, luci e verricello, Menu pausa. Schema Simulatore e tasti personalizzati nelle impostazioni.
- Ciò che non ha un tasto suo sta nella ruota delle azioni (tenendo View).
- Dentro la zona morta si restituisce 0 esatto, altrimenti il pilota automatico non ferma l'elicottero.
- Ogni schermata nuova (mappa, missioni, risultati) si deve poter usare con croce, A e B.
- Tasti già prenotati: View breve = mappa (Fase 7); "Ora e meteo" nella ruota (Fase 6).

## 9. Corda, gancio e carichi (la funzione più importante)

### 9.1 Tecnica consigliata
Collegare tanti piccoli segmenti leggeri a un carico pesantissimo fa esplodere i motori fisici. Usa quindi due livelli:
- **Fisica**: un vincolo di distanza **a senso unico** tra punto di aggancio e carico, che tira ma non spinge, con un filo di elasticità (1-2%) e smorzamento. La tensione si applica sia al carico sia all'elicottero, nel punto esatto del gancio.
- **Aspetto**: una corda di 32 nodi (Verlet o XPBD) che segue i due estremi, si piega quando è lenta, vibra quando è tesa, sventola col vento e si appoggia su terreno, tetti e acqua.

Se provi una soluzione migliore, confrontala con questa e tieni la più stabile.

### 9.2 Comportamento
- Lunghezza da 0 a 40 m, 3 m/s, con partenza e arresto graduali. Il gancio vuoto pesa 25 kg e oscilla.
- La corda è intrecciata, spessa circa 4 cm, con texture e ombra propria. Gancio in metallo con sicura che si apre e si chiude.
- **Mai**: corda rigida come un bastone, attraverso l'elicottero o il terreno, che si allunga come gomma, che trema da ferma.
- Sgancio di emergenza sempre disponibile: il carico cade con la velocità che aveva.
- L'elicottero alleggerito di colpo tende a salire.
- Sbattere il carico contro un ostacolo lo danneggia e dà uno strattone all'elicottero.

### 9.3 Agganciare qualsiasi cosa
- **Ogni oggetto mobile del mondo è agganciabile**, non solo quelli delle missioni: casse, auto, barche, tronchi, massi, panchine, cassonetti, l'altro elicottero.
- Usa un unico componente `Carico` con: massa, dimensioni, punti di aggancio, resistenza all'aria, galleggiamento, tipo di imbracatura, fragilità, suono. Aggiungere un nuovo oggetto deve richiedere poche righe.
- Entro 2,5 m l'oggetto si illumina sui bordi e compaiono nome e peso. Tocco il pulsante e il gancio si aggancia con un movimento breve e un suono metallico.
- Le imbracature compaiono in base all'oggetto: 4 cinghie per container e veicoli, rete per merci sfuse, cappio per tronchi, fascia per barche.
- Gli oggetti fissi (case, alberi, hangar) non si agganciano: messaggio chiaro.
- Una volta posato, il carico resta dove l'ho lasciato, anche dopo aver salvato.

### 9.4 Effetti sul volo
- Il carico oscilla come un pendolo in base alla lunghezza della corda: più è corta, più veloce oscilla.
- Accelerazioni brusche lo fanno dondolare; volando dolci resta fermo.
- La resistenza dell'aria lo sposta indietro in crociera. I container ruotano lentamente su se stessi.
- Il vento del rotore lo spinge e lo fa oscillare se la corda è corta.
- **Troppo pesante**: la corda si tende, le ruote del carico si alleggeriscono, il motore urla, l'elicottero non sale. Indicatore rosso con peso attuale / massimo.
- In acqua: galleggia o affonda, fa resistenza, è più pesante appena esce e gocciola per 15 secondi.

### 9.5 Verricello di soccorso (solo Seahawk)
- Fino a 75 m, massimo 270 kg, dal portellone destro aperto.
- Recupera persone: chi è in acqua nuota verso l'imbracatura, si aggancia, sale ruotando piano e viene portato a bordo.
- Una persona a bordo del Seahawk sta sul portellone e guida il cavo con la mano.

### 9.6 Carichi iniziali

| Oggetto | Peso | Dove | Chi lo solleva |
|---|---|---|---|
| Persona | 80 kg | mare, rifugio | Seahawk (verricello) |
| Barile | 200 kg | ovunque | entrambi |
| Cassa di legno | 500 kg | aeroporto, isolotto | entrambi |
| Piccolo aereo da turismo | 750 kg | aeroporto | entrambi |
| Rete di merci | 900 kg | porto, aeroporto | entrambi |
| Automobile | 1.400 kg | paese, strade | entrambi |
| Tronchi | 1.500 kg | bosco | entrambi |
| Gommone | 1.600 kg | porto, isolotto | entrambi |
| Container vuoto | 2.300 kg | porto, aeroporto | entrambi |
| Fuoristrada militare | 2.500 kg | deserto, aeroporto | entrambi, Seahawk al limite |
| Masso | 3.500 kg | montagna | Chinook |
| Furgone | 3.800 kg | paese | Chinook |
| Seahawk ripiegato | 6.200 kg | isolotto, aeroporto | Chinook |
| Camion | 8.000 kg | aeroporto, strade | Chinook |
| Container pieno | 10.000 kg | porto | Chinook |
| Autobus | 11.000 kg | paese | Chinook, al limite |
| Caccia parcheggiato | 14.500 kg | aeroporto | nessuno: serve a mostrare il sovraccarico |

## 10. Mappa

Terreno di 10 × 10 km (coordinate da −5.000 a +5.000, centro 0,0), circondato da mare e rilievi lontani fino all'orizzonte. Nessun caricamento durante il volo.

| Zona | Centro (X, Z) | Contenuto |
|---|---|---|
| Mare | X minore di −500 | fondale fino a −80 m, acqua bassa turchese vicino a riva |
| Isolotto del faro | (−2.800, −400) | seconda base, sezione 6 |
| Spiaggia e porto | (−600, 900) | moli, gru, container, barche ormeggiate |
| Paese | (300, −700) | 40-60 case mediterranee, chiesa, piazza, strade, auto |
| Aeroporto | (1.300, 1.900) | vedi sotto |
| Bosco | (1.900, −900) | conifere e latifoglie, segheria |
| Montagne | (3.200, −3.200) | cima a 1.200 m, neve oltre 950 m, gola stretta, pareti di roccia |
| Rifugio | (2.700, −2.600), 850 m | casa in pietra, spiazzo piccolo e inclinato |
| Deserto | (3.500, 3.200) | dune fino a 25 m, terra secca, relitti, pista sterrata |

**Aeroporto**, base principale:
- Pista 18/36 da 2.000 × 45 m con numeri, soglie, strisce, segni di gomme, luci di bordo e di avvicinamento.
- Vie di rullaggio, piazzale, 6 piazzole con la H, manica a vento che segue il vento vero.
- 3 hangar in cui si entra davvero, uno abbastanza grande per il Chinook. Torre di controllo, caserma antincendio, deposito carburante, recinzione.
- Mezzi parcheggiati e in movimento lento: autobotte, trattorini, camion, pompieri. Un aereo da trasporto fermo.

**Terreno**:
- Generalo con uno script ripetibile: rilievi, erosione, letti di torrente, coste irregolari. Niente colline tutte uguali fatte solo di rumore.
- Dettaglio crescente da vicino con LOD continuo, senza scatti visibili né fessure.
- 8 materiali miscelati per pendenza, quota e zona: sabbia, terra, erba, roccia, ghiaia, fango, neve, asfalto. Proiezione sui tre assi sulle pareti ripide, variazione su larga scala per nascondere le ripetizioni.
- Una **mappa dei materiali leggibile dal codice**: la usano polvere, suoni e attrito.
- Vegetazione a istanze: erba vicina, cespugli, alberi con versione semplificata da lontano. Tutta mossa dal vento. Erba solo vicino all'elicottero, con densità legata alla qualità.

**Mare**:
- Onde direzionali con almeno 4 scale, stessa funzione su GPU e CPU, così barche e carichi galleggiano dove si vede l'acqua.
- Riflessi del cielo e del sole, trasparenza in base alla profondità, schiuma su creste e riva, colore diverso al largo.
- Stato del mare regolabile da calmo a tempesta.

Ai confini: avviso, poi l'elicottero viene riportato dolcemente indietro.

## 11. Ombre

- **Ombra dedicata per l'elicottero**: una shadow map separata (2048 px in Alta, 1024 in Media), che inquadra solo elicottero, corda e carico. È sempre nitida da vicino, qualunque sia la distanza dal resto del mondo.
- **Ombre del mondo**: 2 cascate in Media, 3 in Alta, con passaggi invisibili, stabilizzate perché non tremino quando la telecamera si muove.
- **Sfocatura realistica**: il bordo si allarga con l'altezza di circa 0,9 cm per ogni metro. A terra è netto, a 100 m di quota è sfumato di circa 90 cm.
- L'ombra segue dune, rocce, edifici e onde (sull'acqua più tenue).
- **Pale**: a giri bassi si vede l'ombra di ogni pala; a regime diventa un disco semitrasparente con un leggero sfarfallio.
- Ombra di contatto scura e morbida sotto le ruote quando tocca terra.
- L'ombra della polvere scurisce leggermente il terreno sotto la nuvola.
- **Errori da non accettare**: scalini, tremolio, ombra staccata dalle ruote, ombra che sparisce a una certa distanza, strisce sulle superfici.

## 12. Vento del rotore: sabbia, terra, erba, acqua

### 12.1 Calcolo
Un solo sistema `VentoRotore` calcola il flusso; particelle, erba, acqua, persone, bandiere e carichi lo leggono tutti.
- Velocità indotta: `v = √(T / (2 · ρ · A))`, con T = spinta, ρ = 1,225, A = area dei dischi. La scia arriva a circa 2v: intorno a 25-28 m/s per entrambi a pieno carico.
- Comincia a toccare il suolo sotto 1,5 diametri di altezza e cresce fino al massimo sotto mezzo diametro.
- Al suolo l'aria si apre **ad anello verso l'esterno**, con velocità massima a circa 1 raggio dal centro, poi cala.
- **Chinook**: due getti che si uniscono, con uscite più forti ai due lati e più deboli davanti e dietro.
- Il vento atmosferico e la velocità di volo spostano e piegano tutto: volando basso in avanti la nuvola resta dietro.

### 12.2 Superfici

| Superficie | Cosa succede |
|---|---|
| Sabbia | nuvola densa color ocra; rasoterra corrono veli di sabbia ad anello, poi il bordo si arrotola verso l'alto e ricade; dopo 3-4 secondi di hovering basso avvolge l'elicottero e la visibilità scende a 15-20 m |
| Terra secca | polvere marrone più bassa, sassolini che rotolano |
| Erba | si piega a onde verso l'esterno; volano fili e foglie; poca polvere |
| Bosco | rami che si agitano, foglie e aghi strappati |
| Neve | nuvola bianca brillante, luce diffusa, orizzonte che sparisce |
| Asfalto | quasi nulla: poca polvere, cartacce |
| Acqua | cerchi concentrici che si allargano, superficie schiacciata e biancastra al centro, corona di spruzzi nebulizzati, gocce sul vetro; arcobaleno col sole alle spalle |
| Roccia, ghiaia | sassolini e sbuffi brevi |

### 12.3 Aspetto delle particelle
- Tre strati: **veli** rasoterra veloci, **nuvole** volumetriche morbide, **granelli** singoli vicini alla telecamera.
- Morbide a contatto con terreno e fusoliera, senza tagli netti. Illuminate dal sole, con ombra propria: chiare in controluce, scure dal lato opposto.
- Il colore viene dal terreno sottostante.
- Nascono, si allargano, rallentano, salgono, ricadono e svaniscono in 4-12 secondi. Quando mi allontano la nuvola resta sospesa e si dirada col vento.
- Il faro di notte disegna un cono dentro la polvere.
- La polvere resta in parte sull'elicottero (sezione 5.4) e i segni restano sul terreno per 60 secondi.
- Quantità indicative su GPU: Bassa 3.000, Media 10.000, Alta 30.000, Ultra 80.000.
- Su iPad il limite vero non è il numero ma quante superfici trasparenti si sovrappongono. Disegna le nuvole a metà risoluzione e ricomponile con attenzione ai bordi; meglio poche particelle grandi e belle che tante piccole.
- **Errori da non accettare**: sbuffi tutti uguali, quadrati visibili, particelle che attraversano il terreno, nuvola che appare o sparisce di colpo, polvere sull'asfalto come nel deserto.

## 13. Animazioni

- **Pale**: 
  - ferme: cadenti verso le punte, dondolano col vento;
  - in accelerazione: si raddrizzano man mano;
  - a regime: disco sfocato con pale appena intuibili, conico verso l'alto di 3-5° in base allo sforzo e inclinato secondo il ciclico;
  - passaggio graduale tra pale vere e sfocate, mai uno scatto.
- **Effetto ruota di carro**: a 60 fps il rotore di coda del Seahawk fa circa 120° per fotogramma e sembrerebbe girare a caso. Usa la versione sfocata, non la rotazione pura.
- Piatto oscillante e aste che seguono davvero i comandi.
- Turbine: tremolio dell'aria calda dietro gli scarichi, fumo leggero all'accensione.
- Ammortizzatori, ruote che girano e frenano, portellone, rampa, verricello, gancio: movimenti con accelerazione e rallentamento, mai lineari.
- Vibrazione della fusoliera legata ai giri, più forte in traslazione e con carico pesante.
- Piloti e persone con pose e transizioni morbide. Pochi personaggi, ma animati bene.
- Mondo vivo: manica a vento, bandiere, alberi, barche ormeggiate che dondolano, gabbiani, auto sulle strade, fumo dai camini.

## 14. Luce, cielo e meteo

- Ora del giorno da 0 a 24, regolabile e scorrevole. Sole, cielo, nebbia e riflessi cambiano insieme. Partenza predefinita alle 17:30, luce calda e ombre lunghe.
- Cielo fisicamente plausibile, nuvole con ombra sul terreno, foschia che aumenta con la distanza e azzurra le montagne.
- Notte volabile: luna, stelle, luci di aeroporto, paese e faro.
- Meteo: sereno, nuvoloso, pioggia, vento forte, nebbia, tempesta di sabbia nel deserto. Passaggi graduali.
- Post-processing sobrio: tone mapping e bloom leggero solo su luci vere. Antialiasing MSAA 4x, che sui chip Apple costa poco. Occlusione ambientale precalcolata nelle texture, non a schermo. Sfocatura di movimento solo sulle pale. Tutto disattivabile.
- Stile fotografico e naturale, come una ripresa vera. Niente colori saturi da cartone.

## 15. Audio

- Su iPad l'audio parte solo dopo un tocco: attivalo con il pulsante Gioca e riattivalo quando torno nell'app.
- Tutto posizionato nello spazio, con effetto Doppler e attenuazione con la distanza. Da lontano si sentono solo i colpi bassi delle pale.
- **Battito delle pale** alla frequenza vera: numero di pale × giri / 60. Seahawk circa 17 colpi al secondo; Chinook circa 11 per rotore, con il tipico schiocco doppio in virata e in discesa.
- Strati separati: turbina, trasmissione, pale, vento sulla fusoliera, coda. Ciascuno segue giri, potenza e velocità.
- Esterno pieno, abitacolo ovattato con cuffie. Portellone aperto: torna il rumore del vento.
- Corda che cigola in tensione, scatto del gancio, tonfi diversi per metallo, legno e sabbia, acqua, sabbia sulla fusoliera.
- Ambiente: mare, gabbiani, vento in quota, onde sugli scogli, paese.
- Radio con frasi brevi di torre e faro, in testo; voce facoltativa.
- Avvisi sonori: giri bassi, sovraccarico, terreno vicino, carburante.

## 16. Interfaccia e missioni

**Menu**: hangar 3D con l'elicottero scelto che gira lentamente e luci da studio. Voci grandi e comode da toccare: Volo libero, Missioni, Addestramento, Impostazioni, Comandi, Crediti.

**Volo libero**: scelgo elicottero, base (aeroporto o isolotto), ora, meteo, stato del mare.

**HUD** pulito, bianco con ombra leggera, leggibile sulla sabbia chiara: velocità, quota e altezza dal suolo, velocità verticale, bussola, potenza, giri, carburante, vento. Con la corda calata: lunghezza, peso / massimo, distanza del gancio dal suolo, inclinazione dell'oscillazione. Tre livelli: completo, minimo, spento. Non deve mai finire sotto i pollici.

**Mappa** a schermo intero con zone, basi, la mia posizione e carichi.

**Addestramento** in 5 passi brevi: decollo, traslazione, hovering, gancio, atterraggio sull'isolotto.

**Missioni**:

| # | Titolo | Elicottero | Cosa si fa |
|---|---|---|---|
| 1 | Primo volo | Seahawk | dall'aeroporto alla spiaggia e ritorno |
| 2 | Posta per il faro | Seahawk | una cassa sulla piazzola dell'isolotto, con vento laterale |
| 3 | Uomo in mare | Seahawk | recupero di 3 persone col verricello |
| 4 | Il porto | Chinook | 3 container dal molo all'aeroporto |
| 5 | Rifugio | a scelta | rifornimenti a 850 m con vento forte |
| 6 | Tempesta di sabbia | Chinook | recupero di un fuoristrada nel deserto con visibilità scarsa |
| 7 | La strada bloccata | Chinook | massi da spostare nella gola |
| 8 | Fratello maggiore | Chinook | riporta all'aeroporto il Seahawk guasto fermo sull'isolotto |

Ogni missione: introduzione di due righe, indicatore dell'obiettivo, punti di controllo, da 1 a 3 stelle per tempo, precisione e delicatezza col carico. Si può riprovare subito.

**Salvataggio** automatico sull'iPad di impostazioni, stelle e posizione dei carichi, con un pulsante per esportare e reimportare il salvataggio, perché Safari può cancellare i dati dei siti poco usati. Testi in italiano, facili da tradurre.

## 17. Prestazioni su iPad

- Obiettivo: **60 fps stabili su iPad con chip M in qualità Alta**, almeno 30 stabili sugli altri in Media. Il momento peggiore è il Chinook in hovering nella sabbia con un carico al tramonto: provalo sempre.
- Meglio 30 fps costanti che 60 che saltano: se il dispositivo non regge, blocca a 30.
- **Risoluzione**: non usare quella piena dello schermo. Parti da un fattore 1,5 e adattala da sola tra 1,0 e 2,0 in base ai tempi misurati.
- Budget per fotogramma: meno di 200 draw call, meno di 1,2 milioni di triangoli visibili, meno di 400 MB tra texture e geometrie.
- **Calore e batteria**: dopo 10 minuti l'iPad scalda e rallenta. La qualità deve scendere a piccoli passi, senza che me ne accorga.
- Primo caricamento sotto 45 MB e con barra vera; il resto si carica dopo, durante il menu. Asset totali sotto 90 MB.
- Istanze per vegetazione, case, container. LOD ovunque. Riuso degli oggetti invece di crearli e distruggerli durante il volo.
- Quando il gioco va in secondo piano, ferma disegno e audio. Se Safari perde la scheda video, recupera senza ricaricare la pagina.
- Livelli Bassa / Media / Alta / Ultra, scelti da soli al primo avvio e poi modificabili.

## 18. Test

Costruisci questi strumenti nella Fase 0 e usali sempre.

- **Parametri nell'indirizzo**: `?heli=ch47&pos=3500,3200&alt=6&hdg=90&ora=17.5&meteo=sereno&cam=esterna&carico=auto&corda=15&hud=0&seed=1`
- **Interfaccia di prova** `window.__sim`: legge e imposta lo stato, avanza di N passi di fisica, mette in pausa, fissa la telecamera.
- **Script Playwright** che apre il gioco, imposta la scena, salva screenshot o sequenze di fotogrammi, e fallisce se ci sono errori in console.
- Lavori in una macchina cloud **senza scheda video**: il browser disegna via software, lentamente. Va bene per foto e sequenze a bassa risoluzione, con il ciclo di gioco fermo e il tempo fatto avanzare a mano. Prova sempre anche con dimensioni e tocchi da iPad.
- **Non dichiarare mai gli fps misurati nel cloud**: sono falsi. Le prestazioni vere le leggo io dall'iPad.
- **Pagina di diagnosi** `?diagnosi=1`, grande e leggibile, così ti mando uno screenshot: modello e versione rilevati, WebGPU sì / no, limiti della scheda video, risoluzione, fps medi e minimi, tempi, draw call, triangoli, memoria stimata, versione del gioco, ultimi errori.
- **Prova automatica** `?prova=1`: 60 secondi di volo guidato attraverso le scene più pesanti, poi una schermata con i risultati da fotografare.
- Se il gioco si blocca, mostra un messaggio leggibile con l'errore, mai uno schermo nero.
- In basso nel menu scrivi sempre data e numero della versione, così so se sto provando quella nuova.

**Test automatici di fisica**, da rilanciare a ogni modifica di `src/physics`:
1. Hovering automatico per 60 s: spostamento sotto 0,5 m.
2. Stessa manovra a 30, 60 e 144 fps: posizione finale entro 0,5 m.
3. Seahawk con 3.500 kg: non si solleva. Chinook con 10.000 kg: si solleva. Caccia da 14.500 kg: nessuno.
4. Corda con 10.000 kg e strattoni per 60 s: allungamento sotto il 3%, nessun valore non valido.
5. Pendolo: con elicottero bloccato e corda da 20 m il periodo è circa 9 s, tolleranza 10%.
6. Pale del Chinook su un giro completo: distanza minima tra le pale dei due rotori sempre maggiore di zero.
7. Atterrato per 120 s su un pendio di 5° con vento forte: spostamento sotto 5 cm, nessun tremolio.
8. Carico galleggiante: rimane sulla superficie visibile, scarto sotto 20 cm.

**Scene di controllo visivo**, da fotografare a ogni fase che le riguarda:
A. Chinook in hovering a 5 m sul deserto, tramonto, di lato.
B. Seahawk sulla piazzola del faro, da 3 m.
C. Chinook con container sopra il porto, dall'alto.
D. Seahawk a 4 m sull'acqua, controluce.
E. Ombra del Seahawk su dune a 2, 20 e 100 m di altezza.
F. Abitacolo di entrambi in virata.
G. Gola di montagna con nebbia al mattino.
H. Aeroporto di notte con luci accese.

## 19. Fasi

Alla fine di ogni fase:
1. Porta il lavoro su `main` (apri e unisci la pull request, oppure dimmi dove toccare per farlo) e controlla che la pubblicazione sia riuscita.
2. Mandami **il link da aprire in Safari** e gli screenshot.
3. Dimmi in 5 righe cosa è cambiato, cosa provare con le dita e cosa non ti convince.
4. Fermati e aspetta il mio ok.

| Fase | Contenuto | È finita quando |
|---|---|---|
| 0. Piano | controllo strumenti e file, ispezione dei 2 modelli, `CLAUDE.md`, `PROGRESSI.md`, strumenti di test, pubblicazione online | so quali parti dei modelli sono separate e quali no, e apro dal mio iPad un link con i 2 elicotteri visibili e la pagina di diagnosi |
| 1. Volo | terreno di prova, elicotteri grezzi, fisica, comandi touch, telecamere | pilotare con i pollici è già divertente e i test 1 e 2 passano |
| 2. Seahawk | preparazione del modello, materiali, abitacolo, animazioni, ripiegamento | regge da 2 metri di distanza |
| 3. Chinook | come sopra, con due rotori e rampa | test 6 superato, livrea originale intatta, regge da 2 metri di distanza |
| 4. Corda e carichi | gancio, verricello, componente `Carico`, almeno 8 oggetti della tabella tra 200 e 14.500 kg | test 3, 4 e 5 superati, agganciare è naturale |
| 5. Mondo | terreno, mare, aeroporto, isolotto, paese, porto, montagne, deserto | si vola ovunque sul mio iPad senza scatti e il test 7 passa |
| 6. Effetti | ombre, vento del rotore, tutte le superfici, meteo, ora del giorno | scene A, D, E convincenti anche in movimento |
| 7. Gioco | audio, HUD, menu, addestramento, missioni, salvataggio | tutte le 8 missioni si completano |
| 8. Rifinitura | prestazioni, difetti, dettagli rimandati | nessun difetto noto grave, obiettivo fps raggiunto |

Nella Fase 0 fammi al massimo 3 domande, solo se la risposta cambia davvero il risultato.

## 20. Regole di lavoro

1. **Guarda prima di dire "fatto".** Per modelli e luci bastano le foto; per sabbia, corda, pale e onde servono almeno 12 fotogrammi in sequenza.
2. **Sii il critico più severo.** Per ogni scena di controllo scrivi i 5 difetti più evidenti, correggili, rifotografa. Almeno 3 giri per elicotteri, sabbia, ombre e corda.
3. **Confronta** ogni elicottero nel gioco con il modello originale renderizzato con Blender, dalla stessa angolazione e con le due immagini affiancate: forma, colori e scritte non devono peggiorare. Se ci sono foto di riferimento, confronta anche con quelle.
4. **Sii sincero.** Se qualcosa è venuto a metà o non è fattibile bene nel browser, dillo e proponi l'alternativa migliore.
5. **Niente segnaposto** nella versione finale di una fase: né cubi, né testi finti, né pulsanti che non fanno nulla.
6. **Un problema alla volta.** Se una correzione non funziona dopo 3 tentativi, fermati, cerca la causa vera e spiegamela.
7. **Non rompere ciò che funziona**: rilancia i test di fisica e una foto delle scene già approvate prima di chiudere ogni fase.
8. **Commit e push** a ogni passo funzionante, con messaggio in italiano: la macchina cloud è temporanea e ciò che non è su GitHub si perde. Aggiorna `PROGRESSI.md` con fatto, da fare, problemi aperti e decisioni, così una nuova sessione riparte da lì.
9. **Valori in `config.ts`**, mai sparsi nel codice. Se dico "più pesante" o "più sabbia", devi cambiare un numero.
10. **Poche cose fatte benissimo.** Se il tempo non basta, l'ordine di importanza è: elicotteri, volo, corda, sabbia e ombre, mappa, missioni, resto.

Comincia dalla Fase 0.
