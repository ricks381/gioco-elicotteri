# Progressi

## A che punto siamo

**Fase 0 completata, in attesa dell'ok dell'utente.** Dopo l'ok si passa alla Fase 1 (volo di base).

| Fase | Stato |
|---|---|
| 0. Basi | fatta, da provare su iPad |
| 1. Volo | da fare |
| 2. Seahawk | da fare |
| 3. Chinook | da fare |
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

## Richieste dell'utente da ricordare

- **Fase 3:** il Chinook ha circa 15.000 triangoli contro i 64.000 del Seahawk. Aggiungere dettagli veri dove serve (mozzi, pale, piatti oscillanti, carrelli, rampa, abitacolo) **senza cambiare la livrea**.
- iPad dell'utente: Air M2, iPadOS 27.2.1.

## Problemi aperti

- **Prestazioni sull'iPad ancora sconosciute**: servono le schermate di Diagnosi e Prova.
- Seahawk: rotore di coda dal lato sbagliato (sinistra) e senza i 20° di inclinazione. Fase 2.
- Seahawk: mancano vetri, cloche, collettivo e piloti; la coda pieghevole è da tagliare. Fase 2.
- Chinook: rotori non sfasati di 60°, porta destra solo dipinta, mancano piatti oscillanti e piloti. Fase 3.
- Nuvole ancora semplici e piazzale senza dettagli: il mondo arriva nella Fase 5, il cielo definitivo nella Fase 6.
- Se la scheda video si interrompe compare un messaggio con "Riprova". Il recupero automatico è rimandato alla Fase 8.

## Decisioni

- **Parti riconosciute da posizione e forma**, non dai nomi: nei file i nomi non sono utili. Le regole stanno in `tools/parti.mjs`.
- **Texture in WebP**, non KTX2: pesano poco e bastano per due modelli. Si decide nelle Fasi 2 e 3 guardando la memoria sull'iPad, insieme a LOD e forme per gli urti.
- **Curva colori ACES** al posto di AgX: con AgX la scena delle 17:30 era grigia e piatta.
- **Rapier caricato solo quando serve**: la pagina si apre prima.
- **Test di fisica di `PROMPT.md` §18**: 1 e 2 con il volo (Fase 1), 6 con il Chinook (Fase 3), 3, 4, 5 e 8 con corda e carichi (Fase 4), 7 con il terreno vero (Fase 5).
- **Scene di controllo A-H**: si aggiungono a `tools/foto.mjs` quando esistono i luoghi.
