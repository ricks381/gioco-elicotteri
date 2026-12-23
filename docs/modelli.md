# I due modelli: cosa è separato e cosa no

Ispezione della Fase 0, con le aggiunte della Fase 2. I file originali in `modelli/` non si toccano mai. Il gioco usa le copie in `public/modelli/`, create da `npm run modelli`.
I numeri completi (perni, triangoli per parte) sono in `docs/modelli.json`.

| | SH-60B Seahawk | CH-47 Chinook |
|---|---|---|
| Triangoli dell'originale | 63.968 | 15.386 |
| Pezzi di geometria staccati | 571 | 595 |
| Materiali | 3 | 8 |
| Texture | 6: una da 2048, cinque da 1024 | 4: due da 2048 identiche, due da 512 |
| Peso, originale → gioco | 11,84 → 17,0 MB (con piloti, dettagli e versioni leggere) | 9,55 → 1,53 MB |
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
| 2 mozzi | separati, semplici |
| 3 + 3 pale | separate, solo 32 triangoli l'una |
| Rampa | separata, nel file è aperta, con 2 scivoli |
| Vetri | separati |
| Ruote (anteriori doppie, posteriori singole) | separate |
| Ammortizzatori | separati |
| 2 cloche e 2 collettivi | separati |
| 2 ganci sotto la pancia (davanti e dietro) | staccati nella geometria, da nominare nella Fase 4. Manca quello centrale |
| Sedili, cruscotto, pedali, panche arancioni | presenti, semplici |
| Porta anteriore destra | **solo dipinta** sulla texture (Fase 3) |
| Piatti oscillanti | **mancano** (Fase 3) |
| Piloti | **mancano** (Fase 3) |

Difetti del modello da sistemare nella Fase 3:
- i due rotori non sono sfasati di 60° (pale davanti a 54°, 173°, 295°; dietro a 16°, 135°, 253°);
- mozzi, pale, carrelli e rampa sono poveri di dettagli: vanno arricchiti **con geometria vera, senza cambiare la livrea** (richiesta dell'utente).
