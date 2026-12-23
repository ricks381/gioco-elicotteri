# Progressi

## A che punto siamo

**Fase 3 (Chinook) completata, in attesa dell'ok dell'utente.** Dopo l'ok si passa alla Fase 4 (corda e carichi).

| Fase | Stato |
|---|---|
| 0. Basi | fatta |
| 1. Volo | fatta |
| 2. Seahawk | fatta, fluida su iPad |
| 3. Chinook | fatta, da misurare su iPad |
| 4. Corda e carichi | da fare |
| 5. Mondo | da fare |
| 6. Effetti | da fare |
| 7. Gioco | da fare |
| 8. Rifinitura | da fare |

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

## Richieste dell'utente da ricordare

- iPad dell'utente: Air M2, iPadOS 27.2.1.

## Misure vere sull'iPad (Air M2, 23 dicembre 2026, versione a8d7b11)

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

- Seahawk: ripiegato è lungo 13,15 m contro i 12,5 veri, perché il modello ha la torretta sul muso. Il tessuto dei sedili è sfocato da meno di mezzo metro.
- Seahawk: verricello e gancio si vedono ma non lavorano ancora. Fase 4.
- Chinook: con la rampa chiusa resta aperta la parte alta del portello, come nei Chinook veri in volo con il portello superiore riposto. I tre ganci si vedono ma non lavorano ancora: Fase 4.
- Chinook: guardando dritto in basso dall'abitacolo, le maniche del pilota sono tagliate.
- Le misure sull'iPad qui sopra sono di prima del nuovo Chinook: vanno rifatte.
- Terreno, alberi e hangar sono di prova: il mondo vero arriva nella Fase 5. Nuvole ancora semplici: il cielo definitivo arriva nella Fase 6.
- Il volo è ancora muto, senza polvere sollevata dal rotore e senza vibrazioni: suoni ed effetti arrivano nella Fase 6.
- Se la scheda video si interrompe compare un messaggio con "Riprova". Il recupero automatico è rimandato alla Fase 8.

## Decisioni

- **Leva sinistra in verticale**: in *Realistica* è il collettivo e resta dove la si lascia, come chiede `PROMPT.md`. In *Assistita* torna al centro e la quota si mantiene da sola: è più facile con i pollici.
- **Gancio e mappa senza pulsanti** finché non fanno qualcosa (niente pulsanti finti).

- **Parti riconosciute da posizione e forma**, non dai nomi: nei file i nomi non sono utili. Le regole stanno in `tools/parti.mjs`.
- **Texture in KTX2** per il Seahawk, con tre livelli di dettaglio. Dalla Fase 3 anche per il Chinook.
- **La mappa di usura e ombre di contatto si calcola in Blender** e si riusa finché la forma non cambia: la preparazione passa da due minuti a 15 secondi.
- **Finestre cercate solo nella pelle esterna**: la plancia sfiora il parabrezza e veniva scambiata per la cornice.
- **Curva colori ACES** al posto di AgX: con AgX la scena delle 17:30 era grigia e piatta.
- **Rapier caricato solo quando serve**: la pagina si apre prima.
- **Test di fisica di `PROMPT.md` §18**: 1 e 2 con il volo (Fase 1), 6 con il Chinook (Fase 3, superato), 3, 4, 5 e 8 con corda e carichi (Fase 4), 7 con il terreno vero (Fase 5).
- **Scene di controllo A-H**: si aggiungono a `tools/foto.mjs` quando esistono i luoghi.
