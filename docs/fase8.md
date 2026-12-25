# Fase 8: la richiesta dell'utente

Scritta il 25 dicembre 2026, parola per parola. A che punto siamo è in `PROGRESSI.md`.

Fai tutta la Fase 8 (Rifinitura) stanotte, da solo. Io dormo: non farmi domande e non aspettare il mio ok. Solo per questa fase vale questo, al posto delle regole "una fase alla volta" e "aspetta l'ok" di CLAUDE.md e PROGRESSI.md.
Leggi CLAUDE.md, PROGRESSI.md (soprattutto "Per chi comincia la Fase 8") e le sezioni 17, 18 e 20 di PROMPT.md. Salva questa richiesta in docs/fase8.md.
Difetti che ho notato io: nessuno per ora.

## Come lavorare senza di me
- Se serve una scelta, prendi la più semplice e reversibile e scrivila in PROGRESSI.md, "Decisioni prese stanotte".
- Prima di iniziare segna in PROGRESSI.md il commit di partenza, così si può tornare indietro.
- Procedi un blocco alla volta. Alla fine di ogni blocco: test, commit, push, pull request, unione su main e controllo della pubblicazione. Hai il mio permesso per unire da solo, ma solo se tutti i test passano. In qualunque momento ti fermi, il gioco online deve funzionare.
- Se un difetto resiste a 3 tentativi, torna alla versione che funzionava, scrivi il motivo e passa al successivo.
- Aggiorna PROGRESSI.md dopo ogni difetto chiuso, così si può riprendere da lì.
- Non chiudere il turno mentre aspetti un comando lungo: la macchina va in pausa se resta inattiva.
- Se hai uno strumento per mandarti un messaggio più tardi in questa stessa sessione, programma subito tre riprese, alle 2:00, 4:30 e 7:00 ora italiana: "Se la Fase 8 non è finita riprendi da PROGRESSI.md, altrimenti non fare nulla". Annullale quando hai finito.

## Blocco 1. Il gioco non si rompe mai
1. Se la scheda video si interrompe, il gioco si riprende da solo e il volo continua da dove era, missione compresa.
2. Voli lunghi: simula almeno 30 minuti con cambi di elicottero, meteo, missioni e pause. La memoria non deve crescere.
3. Calore: se l'iPad rallenta, la qualità cala a piccoli passi e poi risale, senza scatti. Mai toccare l'ombra dell'elicottero.
4. Fai giocare tutte le missioni anche a un pilota maldestro: lento, impreciso, che sbaglia strada, urta e riprova. Nessuna missione deve bloccarsi. Usa i suoi tempi per tarare le stelle: una persona normale deve prenderne 2 al primo tentativo e 3 con un po' di pratica.

## Blocco 2. Fluidità
1. Le medie sono a 60 fps ma i minimi scendono a 45-47 in volo basso, con la corda e con due elicotteri. Trova cosa causa quei singoli rallentamenti ed eliminalo.
2. Alleggerisci la grafica delle scene più pesanti senza differenze visibili: confronta le foto prima e dopo.
3. Porta il primo caricamento sotto i 40 MB, spostando a dopo il menu ciò che non serve subito.

## Blocco 3. Difetti di gioco
1. Planata con un carico pesante: il carico non deve distruggersi se la discesa è corretta.
2. Volo libero: il cielo deve vedersi bene mentre scelgo ora e meteo.
3. Corda tesa contro uno spigolo: deve piegarsi e tirare da lì. Se rende instabile la fisica, lasciala com'è.
4. Rileggi ogni scritta: italiano corretto, breve, chiaro, mai sotto i pollici.

## Blocco 4. Dettagli visivi, dal più visibile
Passaggio degli alberi lontani, nuvola di polvere squadrata da lontano, persone con un viso semplice, maniche del pilota del Chinook, cinghie molli, pezzetti di carta, tessuto dei sedili. Non aggiungere peso: restano validi i limiti di disegni, triangoli e memoria. Le casse piccole dentro il Chinook lasciale fuori.

## Blocco 5. Controllo finale
1. Gioca tutto come farei io, con le dita e con il controller: menu, lezioni, 8 missioni, volo libero, impostazioni, foto, salvataggio. Scrivi i 10 difetti più evidenti e correggili.
2. Rifai le scene di controllo A-H e confrontale con quelle di prima: niente deve essere peggiorato.
3. Rilancia tutti i test: fisica, dita, controller, missioni, fluido, confronto dei due motori grafici.
4. Togli codice e file inutili solo se sei sicuro. Aggiorna CLAUDE.md, PROGRESSI.md e i crediti.

## Vietato
Cambiare le livree o i file in modelli/, togliere o indebolire test per farli passare, riscrivere sistemi che funzionano, cambiare versione delle librerie, forzare i push, toccare le impostazioni di GitHub, dichiarare fps misurati nel cloud.

## Resoconto del mattino
Chiudi con un messaggio breve in italiano semplice: link e versione, cosa hai sistemato, cosa hai rimandato e perché, le decisioni prese, e 8 prove da fare in 15 minuti sull'iPad, compresa ?prova=1.
