# Fase 7: la richiesta dell'utente

Scritta il 24 dicembre 2026, parola per parola. A che punto siamo è in `PROGRESSI.md`.

Fai la Fase 7 (Gioco) in tre parti: 7A, 7B, 7C. Dopo ognuna pubblica, mandami il link, dimmi cosa provare e aspetta il mio ok.

## Regole per tutta la fase
- La grafica è vicina al limite di 200 disegni: indicatori e obiettivi devono costare uno o due disegni in tutto.
- Ogni schermata e ogni azione nuova si usa sia con le dita sia con il controller Xbox. Segui "Aggiungere una funzione nuova" in docs/controller.md.
- Parti da ciò che esiste: ui/suoni.ts, core/sessione.ts, loads/soccorso.ts, loads/posti.ts, ui/mappa.ts, ui/oraMeteo.ts, core/impostazioni.ts. Non creare doppioni.
- Se core/sessione.ts e ui/volo.ts crescono troppo, dividili: suoni e missioni vanno in cartelle proprie, src/audio e src/missioni.

## 7A. Suoni
1. L'elicottero ha strati separati: colpi delle pale, turbina, trasmissione, coda, vento sulla fusoliera. Ognuno segue giri, sforzo, velocità e carico veri. Seahawk e Chinook si riconoscono a occhi chiusi.
2. Colpi delle pale alla frequenza vera: circa 17 al secondo il Seahawk, circa 11 per ogni rotore il Chinook, con lo schiocco doppio in virata e in discesa. Gli altoparlanti dell'iPad non riproducono note così basse: fai impulsi con energia tra 80 e 400 Hz ripetuti a quel ritmo, non una nota bassa continua. Deve sentirsi bene sia dall'iPad sia in cuffia.
3. Spazio: direzione, distanza, effetto Doppler. Da lontano restano solo i colpi bassi. In abitacolo tutto è ovattato; con portellone o rampa aperti torna il rumore.
4. Accensione e spegnimento completi: ronzio elettrico, turbina che sale, prime pale lente, regime.
5. Corda che cigola, verricello, gancio, ruote, porte, urti diversi per materiale, sabbia e pioggia sulla fusoliera, spruzzi.
6. Ambiente in base al luogo: onde, gabbiani, vento in quota, paese, pioggia, notte.
7. Avvisi riconoscibili: giri bassi, sovraccarico, terreno vicino, carburante. Radio di torre e faro con frasi brevi scritte e un fruscio.
8. Volumi separati: generale, elicottero, ambiente, avvisi. Il suono non deve mai gracchiare, fare scatti o stancare dopo dieci minuti.
9. Su iPad: riparti dopo una chiamata o un cambio di app. Controlla se Safari permette, con navigator.audioSession, di suonare anche con la modalità silenziosa.
10. Tu non puoi ascoltare: registra ogni suono fuori dal tempo reale, guardane spettro e volume, verifica il ritmo delle pale e che nulla vada in distorsione. Poi fammi una pagina ?suoni=1, raggiungibile dal menu, dove ascolto ogni strato da solo e muovo giri, sforzo e distanza. A giudicare sono io.
11. Se con la sintesi il suono resta finto, dimmelo e scrivimi quali registrazioni CC0 cercare e dove caricarle.

## 7B. Menu, addestramento e prime missioni
1. Menu principale chiaro: Volo libero, Missioni, Addestramento, Impostazioni, Comandi, Altro. L'elicottero scelto resta il protagonista sullo sfondo.
2. Volo libero: scelgo elicottero, partenza, ora, meteo e stato del mare in una sola schermata.
3. Un motore di missioni unico: ogni missione è una lista di passi scritta in un file di dati (raggiungi, resta fermo, aggancia, consegna nel cerchio, recupera, atterra). Aggiungerne una deve richiedere poche righe.
4. Le missioni preparano da sole luogo, ora, meteo, oggetti e persone, e non toccano gli oggetti che ho spostato in Volo libero.
5. Obiettivo sempre chiaro: una frase, direzione, distanza, segnale visibile nel mondo e sulla mappa. Punti di controllo, "Riprova" immediato, introduzione di due righe che si può saltare.
6. Stelle da 1 a 3 per tempo, precisione e delicatezza. A fine missione spiegami in parole semplici perché ho preso quel voto e come migliorare.
7. Addestramento in 5 passi brevi: decollo, traslazione, hovering, gancio, atterraggio sull'isolotto. Suggerimenti diversi per dita e controller. Chi non ha mai giocato deve riuscirci in pochi minuti.
8. Missioni 1, 2 e 3 della tabella. Per "Uomo in mare" il verricello oggi gestisce una persona a terra: servono 3 persone in acqua con giubbotto, che galleggiano sulle onde, si agganciano e salgono una alla volta.

## 7C. Le altre missioni e il salvataggio
1. Missioni da 4 a 8. Devono essere diverse tra loro: il porto è precisione, il rifugio è vento, il deserto è visibilità, la gola è spazio stretto, l'isolotto è il carico più impegnativo. Se una diventa ripetitiva o troppo lunga, accorciala e dimmelo.
2. Difficoltà crescente, ma tutte si possono iniziare da subito.
3. Eventi piccoli che le rendono vive: persone che salutano, radio che reagisce, meteo che cambia a metà.
4. Tutti gli avvisi e le scritte del volo rivisti: brevi, uno alla volta, mai sotto i pollici, leggibili sulla sabbia chiara e di notte.
5. Salvataggio automatico di stelle, record, impostazioni e oggetti. Esporta e importa in un file, con controllo che il file sia valido.

## Controlli
- Un pilota automatico di prova deve completare davvero tutte e 8 le missioni e l'addestramento, con entrambe le modalità di comando dove ha senso. Prova anche i casi brutti: carico perso, incidente, carburante finito, pausa a metà, uscita e ritorno, persona lasciata in mare. Nessuna missione deve potersi bloccare.
- Gioca ogni missione dall'inizio alla fine guardando le foto: scrivi i 5 difetti più evidenti, correggili, rigioca.
- Rilancia tutti i test di fisica, touch, controller e tools/fluido.mjs. Aggiorna PROGRESSI.md e CLAUDE.md.

La fase è finita quando tutte le 8 missioni si completano, sul mio iPad, sia con le dita sia con il controller. Comincia dalla 7A.
