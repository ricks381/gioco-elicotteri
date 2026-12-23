# I due modelli: cosa è separato e cosa no

Ispezione della Fase 0, con le aggiunte delle Fasi 2 (Seahawk) e 3 (Chinook). I file originali in `modelli/` non si toccano mai. Il gioco usa le copie in `public/modelli/`, create da `npm run modelli`.
I numeri completi (perni, triangoli per parte) sono in `docs/modelli.json`.

| | SH-60B Seahawk | CH-47 Chinook |
|---|---|---|
| Triangoli dell'originale | 63.968 | 15.386 |
| Pezzi di geometria staccati | 571 | 595 |
| Materiali | 3 | 8 |
| Texture | 6: una da 2048, cinque da 1024 | 4: due da 2048 identiche, due da 512 |
| Peso, originale → gioco | 11,84 → 17,0 MB (con piloti, dettagli e versioni leggere) | 9,55 → 14,3 MB (con piloti, dettagli e versioni leggere) |
| Scala applicata | 0,0083193 (rotore 16,36 m) | 0,0767489 (rotori 18,3 m) |
| Verifica della scala | rotore di coda 3,34 m, reale 3,35 | distanza tra i rotori 11,76 m, reale 11,94 |

I nomi dentro i file non dicono nulla: le parti sono state riconosciute dalla posizione e dalla forma. Le regole sono in `tools/parti.mjs`.

## Seahawk

![Originale](foto/seahawk-originale.jpg)
![Parti mobili trovate](foto/seahawk-parti.jpg)
![Nel gioco](foto/seahawk-gioco.jpg)

| Parte | Stato |
|---|---|
| Mozzo e albero del rotore principale | separato |
| 4 pale | separate |
| Piatto oscillante | separato |
| Rotore di coda (mozzo e 4 pale) | separato |
| Stabilizzatore (2 metà) | separato |
| Portellone scorrevole destro | separato, nel file è aperto |
| Verricello di salvataggio | separato |
| Ruote principali e doppia ruota di coda | separate |
| Ammortizzatori | separati |
| Sedili, cruscotto, pedali, panche | presenti e ben fatti |
| Coda pieghevole | non era fusa: è un pezzo staccato nella geometria. Separata e con cerniera (Fase 2) |
| Vetri | mancavano: aggiunti seguendo il bordo di ogni finestra (Fase 2) |
| Cloche | presenti nell'originale, separate (Fase 2) |
| Collettivi | mancavano: aggiunti (Fase 2) |
| Piloti | mancavano: aggiunti, con testa, mani e piedi mobili (Fase 2) |

Errore del modello originale: il **rotore di coda è a sinistra e dritto**. Sul vero SH-60B è a destra e inclinato di 20°. Corretto nella copia di gioco (Fase 2).
La ruota di coda è avanzata sotto la fusoliera: è giusto, è proprio la differenza tra Seahawk e Black Hawk.

## Chinook

![Originale](foto/ch47-originale.jpg)
![Parti mobili trovate](foto/ch47-parti.jpg)
![Nel gioco](foto/ch47-gioco.jpg)

| Parte | Stato |
|---|---|
| 2 mozzi | separati ma semplici: rifatti con cerniere, smorzatori e serbatoi dell'olio (Fase 3) |
| 3 + 3 pale | solo 32 triangoli l'una: rifatte con profilo alare e svergolamento, sfasate di 60° (Fase 3) |
| Rampa | separata, nel file è aperta. Le 2 passerelle sono state staccate: si ripiegano prima che la rampa salga (Fase 3) |
| Vetri | separati |
| Ruote (anteriori doppie, posteriori singole) | separate, rifatte con cerchi e battistrada (Fase 3) |
| Ammortizzatori | separati, rifatti (Fase 3) |
| 2 cloche e 2 collettivi | separati |
| 3 ganci sotto la pancia | rifatti i 2 presenti e aggiunto quello centrale (Fase 3). Lavoreranno nella Fase 4 |
| Cruscotto, consolle, pannello sul soffitto | erano sfocati: ridisegnati nitidi, con levette e manopole in rilievo e strumenti che leggono il volo (Fase 3) |
| Porta anteriore destra | era solo dipinta: tagliata e apribile in due metà, quella bassa fa da scaletta (Fase 3) |
| Oblò | erano dischi opachi: forati, con cornice e vetro (Fase 3) |
| Piatti oscillanti e aste di comando | mancavano: aggiunti (Fase 3) |
| Piloti | mancavano: aggiunti (Fase 3) |
| Scarichi dei motori | metallo brunito dal calore, vuoti dentro (Fase 3) |
| Luci e plafoniere del vano | mancavano: aggiunte (Fase 3) |

La livrea è quella dell'originale: colori, scritte ("U.S. ARMY", "157") e stelle non sono stati ridisegnati, solo ingranditi per restare nitidi da vicino.
I due rotori sono stati controllati per un giro completo: tra le pale restano almeno 1,35 m.
