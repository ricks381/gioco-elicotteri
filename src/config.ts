/** TUTTI i valori regolabili del gioco. Se qualcosa va reso "più" o "meno", si cambia qui. */
export const CONFIG = {
  fisica: {
    /** Passi di fisica al secondo: fissi, indipendenti dai fotogrammi disegnati. */
    passiAlSecondo: 120,
    /** Quanti passi al massimo si recuperano in un fotogramma lento (oltre, il gioco rallenta invece di bloccarsi). */
    maxPassiPerFotogramma: 12,
  },

  disegno: {
    /** Risoluzione rispetto ai punti dello schermo: 2 = piena su iPad, 1,5 = consigliata. */
    risoluzione: 1.5,
    /** Distanza minima e massima visibile, in metri. */
    vicino: 0.1,
    lontano: 25_000,
    /** Apertura verticale della telecamera, in gradi. */
    campoVisivo: 38,
    /** Luminosità generale dell'immagine. */
    esposizione: 0.15,
  },

  cielo: {
    /** Ora di partenza: 17:30, luce calda e ombre lunghe. */
    oraIniziale: 17.5,
    /** Latitudine del luogo e inclinazione stagionale del sole, in gradi. */
    latitudine: 43,
    declinazione: 5,
    /** Ora in cui il sole è più alto. */
    mezzogiorno: 13.25,
    /** Nuvole: quanto cielo coprono e quanto sono dense (0-1). */
    copertura: 0.42,
    densita: 0.36,
    /** Grana delle nuvole: più alto = più piccole e spezzate. */
    quota: 0.7,
    /** Velocità con cui scorrono (0 = ferme). */
    velocitaNuvole: 0.00002,
    /** Velo di foschia attorno al sole e all'orizzonte. */
    foschia: 0.005,
    /** Azzurro del cielo: più alto = più carico, ma l'orizzonte ingiallisce. */
    azzurro: 1.35,
    /** Forza della luce diretta del sole e di quella diffusa del cielo. */
    forzaSole: 118,
    forzaCielo: 1.8,
    /** Distanza, in metri, a cui la foschia nasconde quasi tutto il piazzale. */
    distanzaFoschia: 520,
  },

  ombre: {
    /** Lato dell'immagine dell'ombra, in pixel. */
    risoluzione: 4096,
    /** Lato dell'area coperta dall'ombra, in metri. */
    area: 66,
    /** Morbidezza del bordo. */
    raggio: 2.2,
  },

  piazzale: {
    raggio: 6000,
    /** Lato di una lastra di cemento e larghezza della fuga, in metri. */
    lastra: 7.5,
    fuga: 0.03,
    /** Lato coperto da una ripetizione della texture, in metri. */
    texture: 3,
  },

  vetrina: {
    /** Posizione laterale dei due elicotteri, in metri. */
    postoSeahawk: -11,
    postoChinook: 12,
    /** Giri lenti della telecamera, finché non si tocca lo schermo: gradi al secondo. */
    rotazione: 2.2,
    /** Durata dello spostamento da un elicottero all'altro, in secondi. */
    passaggio: 1.4,
    distanzaMinima: 1.2,
    distanzaMassima: 140,
    /** Quanto la telecamera si allontana a metà strada quando gira attorno a un elicottero (0 = niente). */
    allarga: 0.6,
    /** Di quanti gradi oscilla una parte quando la si tocca nell'elenco, e per quanti secondi. */
    gradiProva: 22,
    durataProva: 3.6,
    /** Luminosità dei colori nella vista delle parti mobili. */
    bagliore: 1.7,
  },

  prova: {
    /** Durata di ogni scena della prova automatica: 6 scene = 60 secondi. */
    secondiPerScena: 10,
    /** I primi secondi di ogni scena non contano: servono a preparare la grafica. */
    secondiScarto: 2,
    /** Copie dei due elicotteri nella scena da 1,2 milioni di triangoli. */
    copie: 15,
    particelleMedie: 10_000,
    particelleAlte: 30_000,
    /** Diametro delle nuvolette di prova, in metri. */
    diametroParticelle: 1.5,
  },
} as const;
