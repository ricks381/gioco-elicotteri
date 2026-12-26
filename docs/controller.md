# Controller: tutto il gioco anche con un controller Xbox

Istruzioni dell'utente del 24 dicembre 2026, salvate parola per parola. Valgono per tutte le fasi: **ogni nuova funzione nasce già con il suo comando su controller e touch, e una fase non è finita se manca uno dei due.** Come sono state realizzate, e le scelte fatte dove il testo lasciava spazio, è scritto in fondo.

> Nuova richiesta: il gioco deve essere giocabile al 100% anche con un controller Bluetooth collegato all'iPad. Il mio è un controller XBOX. TUTTE le azioni possibili nel gioco, nessuna esclusa, devono potersi fare anche dal controller: volo, corda, telecamere, menu, mappa, missioni, impostazioni. I comandi touch restano completi: si aggiunge, non si sostituisce.

## 1. Architettura
- Crea src/input/ con un elenco unico AZIONI: nome in italiano, tipo (asse, pressione, tieni premuto), contesto (volo, menu, mappa, foto), fase in cui nasce.
- Touch, controller e tastiera sono tre sorgenti che producono le stesse azioni. Fisica, corda, telecamere e menu leggono solo le azioni, mai i pulsanti.
- In volo il risultato riempie l'interfaccia Comandi di src/physics/controllo.ts. ATTENZIONE: il pilota automatico controlla se i valori sono esattamente 0 per fermarsi e tenere la quota. Dentro la zona morta devi restituire 0 esatto, altrimenti l'elicottero non si ferma mai.
- Le azioni di fasi future (corda, porte, missioni) hanno già il tasto riservato, ma compaiono a schermo solo quando funzionano.
- Test automatico: fallisce se un'azione esistente non ha un comando sul controller E uno sul touch.

## 2. Lettura del controller
- Gamepad API di Safari (iPadOS 27), mapping "standard": 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12-15 croce, assi 0-1 levetta sinistra, 2-3 levetta destra. LT e RT sono analogici: usa .value.
- Rileggi navigator.getGamepads() a ogni fotogramma, subito prima della fisica. Non conservare l'oggetto vecchio.
- Safari mostra il controller solo dopo la prima pressione: scrivi "Premi un tasto del controller".
- Non usare il tasto Xbox né Condividi: sono di iPadOS.
- Se il mapping non è "standard", avvia una procedura guidata: "premi A", "muovi la levetta sinistra"...
- Con più controller vale l'ultimo usato.

## 3. Sensibilità
- Zona morta circolare 0,10 sulle levette e 0,03 sui grilletti; fine corsa a 0,97. Riscala, così subito fuori dalla zona morta si parte da zero senza scatti.
- Curva progressiva: piccoli movimenti finissimi, comando pieno a fondo corsa. Comandi fini = 40%.
- LB e RB sono tasti: la rotazione cresce in 0,25 s e cala in 0,15 s, così un tocco breve corregge di pochi gradi.
- Tutti i valori in src/config.ts.

## 4. Schema CLASSICO (predefinito)
| Comando | Tocco breve | Tieni premuto |
|---|---|---|
| Levetta sinistra | inclina: avanti, indietro, lati | |
| RT / LT | sali / scendi, in proporzione alla pressione | |
| LB / RB | ruota a sinistra / destra | |
| Levetta destra | telecamera; sguardo in abitacolo | |
| A | aggancia / sgancia (immediato, alla pressione) | |
| B | vista dal gancio sì / no | sgancio di emergenza (0,8 s) |
| X | portellone / rampa | cambia elicottero, fermo in base (1 s) |
| Y | hovering automatico | motore acceso / spento (1 s) |
| Croce su / giù | | accorcia / allunga corda o verricello |
| Croce sinistra | luci | faro |
| Croce destra | gancio o verricello | ripiega pale del Seahawk (1 s) |
| L3 | comandi fini sì / no | |
| R3 | cambia telecamera | con levetta destra su / giù: zoom |
| View | mappa | ruota delle azioni |
| Menu | pausa | |

- Se un tasto ha due funzioni, quella breve parte al rilascio entro 0,35 s; quella lunga mostra un cerchio che si riempie e si annulla lasciando prima.
- In volo il motore si spegne solo in modalità Realistica, dopo 2 s.
- La corda parte lenta e accelera dopo mezzo secondo.
- In Realistica RT e LT muovono la leva del collettivo, che resta dove la lascio. Mostrala nell'HUD.

**Ruota delle azioni**: tengo View, il gioco rallenta al 20%, scelgo con la levetta destra e rilascio per confermare; B annulla. Contiene tutto ciò che non ha un tasto suo: livello HUD, modalità foto, ricentra telecamera, orienta il faro, Assistita / Realistica, ora e meteo, rifornimento, riparti dalla base, elenco comandi. Le voci non disponibili sono grigie e spiegano perché.

## 5. Schema SIMULATORE (a scelta)
Come nel Classico, tranne: levetta sinistra = sali / scendi e ruota; levetta destra = inclina; RT / LT = accorcia / allunga corda in proporzione alla pressione; RB tenuto = comandi fini; LB tenuto = la levetta destra muove la telecamera e RT / LT fanno lo zoom.

## 6. Menu, mappa e foto
- **Menu**: croce o levetta sinistra spostano la selezione, A conferma, B indietro, LB / RB cambiano scheda, levetta destra scorre. Sinistra / destra regolano i cursori. Tenendo premuto, la selezione scorre da sola.
- Selezione sempre evidente (bordo luminoso e leggero ingrandimento), mai persa, mai su voci nascoste. Riaprendo un menu riparte da dove ero.
- **Mappa**: levetta sinistra muove il cursore, LT / RT zoom, A mette la destinazione, B chiude.
- **Foto**: levetta sinistra muove, destra guarda, LT / RT scendono e salgono, LB / RB inclinano, croce su / giù zoom, X nasconde l'interfaccia, A scatta, B esce.
- Vale per OGNI schermata: vetrina, parti mobili, diagnosi, prova, crediti, missioni, risultati, avvisi, errori.
- Controlla che Safari non usi B o la croce per conto suo (indietro, scorrimento, doppia selezione).

## 7. Passaggio tra dita e controller
- Appena uso il controller, i comandi touch svaniscono in 0,3 s e lo schermo resta pulito. Se tocco lo schermo, tornano. Niente da impostare.
- I suggerimenti cambiano da soli: con il controller mostrano A, B, X, Y, LB, RT... con icone disegnate da te, colorate e leggibili sulla sabbia.
- Controller scollegato o scarico: pausa immediata, comandi azzerati, messaggio "Controller scollegato. Ricollegalo o tocca lo schermo". Se si ricollega: "Premi A per continuare".
- App in secondo piano o pannello di sistema: pausa e comandi azzerati. Al ritorno un tasto rimasto premuto non deve fare nulla finché non lo rilascio.

## 8. Particolarità dell'iPad
- **Audio**: in Safari un tasto del controller potrebbe non valere come tocco. Se l'audio resta bloccato, scrivi "Tocca lo schermo una volta per attivare l'audio" e lascia comunque giocare. Vale anche per la condivisione delle foto: salvale nel gioco e condividile poi con un tocco.
- **Schermo che si spegne**: con il controller non tocco mai l'iPad. Usa Screen Wake Lock durante il volo, richiedilo di nuovo quando torno nel gioco e rilascialo in pausa lunga.
- **Vibrazione**: Safari su iPadOS non la supporta. Non mostrare l'opzione se non c'è. Al suo posto usa suoni, scosse leggere della telecamera e segnali nell'HUD per aggancio, tensione della corda, atterraggio duro e sovraccarico.

## 9. Impostazioni del controller
- Disegno di un controller con le funzioni scritte accanto a ogni tasto, aggiornato in base allo schema scelto e apribile anche dalla pausa.
- Schema Classico / Simulatore / Personalizzato; sensibilità separata per volo, rotazione e telecamera; zone morte; inversione degli assi; scambio delle levette; durata del "tieni premuto".
- Riassegnazione: scelgo l'azione e premo il nuovo tasto. Se è già usato, proponi lo scambio. Menu e B non possono restare senza funzione. Pulsante "Ripristina".
- Tutto salvato sull'iPad.

## 10. Controlli
- Pagina ?controller=1 (raggiungibile anche dal menu): nome, mapping, levette, grilletti e tasti in tempo reale, valori grezzi e dopo la zona morta, azione attivata. Leggibile, così ti mando uno screenshot.
- Controller finto per Playwright, sostituendo navigator.getGamepads. Prova: ogni azione in entrambi gli schemi, pressione breve e lunga, scollegamento in volo, passaggio dita-controller, navigazione di ogni schermata.
- Test di sensibilità: 0 esatto nella zona morta, 1 a fondo corsa, nessuno scatto, levetta leggermente difettosa che non muove l'elicottero.
- Rilancia i test di fisica e quelli touch: devono passare come prima.

## 11. È finito quando
1. Dal menu iniziale all'atterraggio faccio tutto senza toccare lo schermo, tranne l'eventuale primo tocco per l'audio.
2. Con le levette ferme l'elicottero si ferma e tiene la quota.
3. Riesco a tenere un hovering preciso e a correggere di mezzo metro.
4. Nessuna azione è raggiungibile solo con le dita.
5. Scollegando il controller in volo non succede nulla di brutto.

## 12. Come procedere
Completa adesso architettura, volo, telecamere e menu esistenti, insieme alla Fase 1. Nelle fasi successive ogni nuova funzione nasce già con il suo comando su controller e touch: una fase non è finita se manca uno dei due.
Alla fine portalo online, mandami il link e una lista di 8 prove da fare con il mio controller Xbox, una per riga. Poi aspetta il mio ok.

---

# Come è stato realizzato

Fatto il 24 dicembre 2026, tra la Fase 4 e la Fase 5.

## Dove sta cosa

| File | Cosa fa |
|---|---|
| `src/input/azioni.ts` | `AZIONI`, l'elenco unico, e `TOCCO`, il comando con le dita di ognuna |
| `src/input/schemi.ts` | quale tasto fa cosa: Classico, Simulatore, menu, foto, mappa, contenuto della ruota; riassegnazione con scambio |
| `src/ui/mappa.ts` | la mappa: cursore, zoom, destinazione, partenze |
| `src/input/lettore.ts` | legge `navigator.getGamepads()` e ignora ciò che era già premuto finché non viene rilasciato |
| `src/input/curve.ts` | zona morta, curva progressiva, rampe di rotazione e corda |
| `src/input/pressioni.ts` | tocco breve e "tieni premuto" sullo stesso tasto |
| `src/input/tastiera.ts` | la tastiera, che produce le stesse azioni |
| `src/input/ingressi.ts` | mette insieme le sorgenti e dice agli altri solo le azioni |
| `src/input/pilota.ts` | dalle azioni ai `Comandi` di `src/physics/controllo.ts` |
| `src/input/guidata.ts` | impara i controller che non sono "standard" |
| `src/input/scelte.ts` | preferenze, salvate in `elicotteri.controller` |
| `src/ui/regia.ts` | collega gli ingressi a menu, volo e foto; passaggio tra dita e controller, scollegamento, audio |
| `src/ui/navigazione.ts` | selezione nei menu e legenda in basso |
| `src/ui/ruota.ts`, `segnali.ts`, `azioniVolo.ts` | ruota delle azioni; cerchio, stati e lampi in volo; cosa fa ogni azione e perché a volte non si può |
| `src/ui/scritte.ts`, `glifi.ts` | suggerimenti che cambiano con il mezzo in uso; icone dei tasti |

## Aggiungere una funzione nuova

1. Una riga in `AZIONI`. Se l'azione è solo prenotata per una fase futura, si segna `futura` e si toglie quando arriva.
2. Il suo comando sul controller in `schemi.ts`: un tasto, oppure una voce di `RUOTA`.
3. Il suo comando con le dita in `TOCCO`. Se è un pulsante deve avere `data-azione` con il nome dell'azione.
4. Cosa fa, in `src/ui/azioniVolo.ts`; se a volte non si può, anche il perché.
5. Nei suggerimenti non si scrive mai "tocca" e basta: si usa `{azione|con le dita|col controller}` (vedi `componi`).
6. Una schermata nuova è navigabile da sola. Le servono solo `data-indietro` sul pulsante che B deve premere e, se vuole, `data-primo` e `data-schede`. `data-primo="sempre"` vince anche sull'ultima voce scelta: serve quando la voce giusta cambia, come la prossima missione da fare.

`npm test` fallisce se manca un comando; `node tools/controller.mjs` gioca davvero con un controller finto.

## Scelte fatte dove il testo lasciava spazio

- **View, tocco breve**: apre la mappa, arrivata con la Fase 5 insieme al mondo di 10 km (senza, i luoghi non si trovano). View o B la chiudono.
- **Mappa**: oltre ai comandi chiesti c'è X = "Parti da qui", che comincia un volo da terra in uno dei luoghi segnati con la H. A toglie la destinazione se il cursore è già lì sopra. La legenda in basso mostra solo ciò che si può fare in quel punto.
- **A sgancia subito** anche in volo, come richiesto. Con le dita resta "tieni premuto mezzo secondo", perché un dito può sfiorare lo schermo per sbaglio.
- **X tenuto, cambia elicottero**: funziona fermo a terra, come il pulsante che c'era già. Se non si può, dice perché.
- **Croce destra tenuta** funziona anche per riaprire pale e coda.
- **Zoom nel Classico**: tenendo R3 la levetta destra fa solo lo zoom. Rilasciandola non cambia telecamera.
- **Tasti fissi**: i tasti dei menu non si cambiano, così non si può mai restare bloccati. In volo Pausa deve sempre avere un tasto, e la ruota pure.
- **Foto**: col controller vanno in "Le mie foto", nel menu e nella pausa. Si condividono poi con un tocco, perché Safari lo pretende. Con le dita resta tutto come prima.
- **Controller a riposo male**: se una levetta sta ferma fuori posto oltre la zona morta, si alza la zona morta nelle Impostazioni. La pagina di prova mostra di quanto.
- **"Indietro" di Safari**: una pagina di guardia nella cronologia assorbe il comando, se B dovesse provocarlo.
- **iPadOS che si prende il controller** (`src/input/fuoco.ts`): vedi sotto.
- **Link nei crediti**: Safari può rifiutare di aprirli dal controller. In quel caso il gioco scrive l'indirizzo e chiede un tocco.

## Il focus: perché i pulsanti mettevano in pausa

Segnalato dall'utente il 24 dicembre 2026, prima con RT e LT, poi (con uno screenshot) "con ogni pulsante che uso".

- **Certo, visto sull'iPad**: sul suo iPad ogni pulsante del controller toglie il focus alla pagina. Arriva `blur`, e `window.focus()` ripetuto per mezzo secondo non lo restituisce. Da iPadOS 26 il sistema usa il controller anche per i propri pulsanti.
- **Certo, dal codice**: il gioco si fermava a ogni `blur`, come per una notifica.
- **Confermato dall'utente il 24 dicembre 2026** ("va tutto bene", dopo la correzione): dopo il `blur` Safari continua a passare i dati del controller, anche se il codice pubblico di WebKit fa pensare di no (`UIGamepadProviderIOS.mm`).
- **La regola** (`src/input/fuoco.ts`): il focus non conta, conta se il controller parla. All'istante del `blur` si fotografa lo stato del controller. Se poi cambia qualcosa, il controller parla e da lì in avanti i `blur` si ignorano. Se per un secondo (`CONFIG.controller.silenzio`) non cambia nulla è muto: pausa, spiegazione e consiglio di aprire il gioco dalla schermata Home. Se si fa risentire la pausa si toglie da sola.
- **Con un dito sullo schermo** un `blur` resta un'interruzione immediata. L'app in secondo piano passa sempre da `visibilitychange`.
- **Se il controller risultasse muto**: dalla pagina non c'è rimedio noto. Resta la schermata Home, dove non ci sono i pulsanti di Safari a prendersi il focus. Da provare.
- **Per capire una pausa inattesa**: in fondo alla schermata di pausa c'è "Fermato da: …" con i tasti premuti. Se il gioco è aperto dal browser o dalla Home lo dice la pagina Diagnosi. La pagina di prova dice quante volte il controller è stato tolto e se dopo "si sente ancora".
- **Prove**: `node tools/controller.mjs cartella focus` (il controller parla) e `muto` (tace).

## Menu, missioni e addestramento (Fase 7B)

Nessun tasto nuovo: valgono quelli dei menu.

- **Menu**: croce o levetta sinistra, A sceglie, B torna indietro, LB e RB cambiano l'elicottero in vetrina, la levetta destra gli gira attorno.
- **Volo libero**: si parte già su "Vola". LB e RB cambiano elicottero, la croce raggiunge partenza, ora, meteo e mare.
- **Missioni e Addestramento**: è già scelta la prossima da fare. A comincia, A salta l'introduzione.
- **In missione** si vola con i tasti di sempre. I suggerimenti mostrano il tasto giusto dello schema in uso, anche se è stato cambiato (`{azione|con le dita|col controller con @azione}` in `src/missioni/dati.ts` e `motore.ts`). La mappa segna l'obiettivo.
- **Menu (☰)**: pausa con "Dal punto di controllo", "Riprova da capo" ed "Esci". Alla fine A porta alla missione seguente, B al menu.

## Altre missioni e salvataggio (Fase 7C)

Nessun tasto nuovo.

- **Rifugio**: nell'introduzione si sceglie Seahawk o Chinook con la croce; A su "Comincia" parte.
- **Salvataggio**: quarta scheda delle Impostazioni, con LB e RB. *Esporta* funziona anche dal controller: se Safari non apre il menu di condivisione, il file va in Download. *Importa* apre la scelta dei file, e Safari la concede solo a un dito: col controller il gioco lo dice e chiede di toccare Importa. Una volta scelto il file, A conferma.

## Cosa si può sapere solo sull'iPad vero

Nel cloud non c'è Safari né un controller. L'utente ha provato il suo controller Xbox e ha approvato: il gioco si comanda e non va più in pausa da solo. Non ha detto nulla di preciso su audio senza toccare lo schermo e schermo che resta acceso.
- **Suoni (Fase 7A)**: nessun tasto nuovo. Volumi in Impostazioni → Suoni (LB e RB cambiano scheda, la croce muove i cursori) e pagina "Ascolta i suoni" nel menu Altro: B chiude.
