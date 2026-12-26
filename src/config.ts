/** TUTTI i valori regolabili del gioco. Se qualcosa va reso "più" o "meno", si cambia qui. */
export const CONFIG = {
  fisica: {
    /** Passi di fisica al secondo: fissi, indipendenti dai fotogrammi disegnati. */
    passiAlSecondo: 120,
    /** Quanti passi al massimo si recuperano in un fotogramma lento (oltre, il gioco rallenta invece di bloccarsi). */
    maxPassiPerFotogramma: 12,
  },

  /** Volo: valori comuni e carattere dei due elicotteri. I dati reali (pesi, misure) stanno in vehicles/dati.ts. */
  volo: {
    /** Durata dell'accensione in secondi: completa e rapida. */
    avvioCompleto: 25,
    avvioRapido: 5,
    /** Prontezza della turbina a dare più potenza, in secondi. */
    rispostaMotore: 0.55,
    /** Efficienza in più quando l'elicottero trasla (0,2 = +20%). */
    traslazione: 0.2,
    /** Sotto questi giri (1 = regime) parte l'avviso. */
    giriBassi: 0.93,
    /** Secondi sotto quel limite prima di avvisare: decollando a tutta leva i giri calano per mezzo secondo, ed è normale. */
    giriBassiPer: 0.8,
    /** In acqua: velocità di discesa e in avanti che la pancia regge (m/s), secondi prima di affondare, e quanti se è già rotto. */
    acqua: { regge: 4, reggeAvanti: 14, affonda: 90, affondaRotto: 9 },
    /** Limiti di velocità verticale all'atterraggio, in m/s: perfetto, duro, con danni; oltre è un incidente. */
    atterraggio: { perfetto: 1.5, duro: 3, danni: 6 },
    /** Anello di vortice nella modalità realistica: quanta spinta si perde, quanto scuote, e quanto ne resta con l'hovering acceso, che se ne tira fuori da solo. */
    vortice: { perdita: 0.5, scossa: 0.5, conHovering: 0.3 },
    /**
     * Motori spenti in volo con l'Assistita: l'elicottero plana da solo. `avanti` = velocità a cui avanza (m/s), `giri` = quanti ne tiene;
     * vicino a terra frena la discesa di tanti m/s² (`frena`) e tocca a `tocca` m/s, il carico appeso a `toccaCarico`; per ogni metro di quota ha ancora `richiama` m/s in avanti, e ne lascia `arriva`.
     * `riserva` = quante volte più a lungo del vero le pale si tengono i giri: 1 = come nella realtà, dove da pochi metri ci si fa male.
     */
    planata: { avanti: 30, giri: 1.07, frena: 3.2, tocca: 0.8, toccaCarico: 1.6, richiama: 0.5, arriva: 1.5, lascia: 5, scendeMassimo: 24, riserva: 7 },
    /** Carburante consumato, in kg per kWh, e rifornimento in kg al secondo. */
    consumo: 0.3,
    rifornimento: 15,
    /** Quanto si aggiusta il motore ogni secondo stando fermi in una base: 0,05 = da 60% a sano in 8 secondi. */
    riparazione: 0.05,

    seahawk: {
      /** Peso totale che il rotore regge a quota zero, lontano dal suolo, con tutto il passo: kg. */
      reggeKg: 10_300,
      /** Potenza massima, in kW, e potenza per vincere l'aria sulle pale. */
      potenza: 2_450,
      profilo: 430,
      /** Carburante alla partenza e pieno; equipaggio e dotazioni: kg. */
      carburante: 1_100,
      equipaggio: 270,
      /** Inerzia (kg·m²): beccheggio, imbardata, rollio. Più alta = più pesante da girare. */
      inerzia: [52_000, 50_000, 10_500],
      /** Ritardo del disco dopo il comando, in secondi. */
      ritardo: 0.12,
      /** Quanto il disco inclinato forza la fusoliera, in N·m per radiante. */
      rigidezza: 230_000,
      /** Inclinazione massima del disco, in gradi. */
      disco: 11,
      /** Smorzamento verticale: velocità verticale che azzera tutto il passo, in m/s. */
      riferimento: 30,
      /** Superfici frenanti (m²): di lato, da sotto, di fronte. */
      resistenza: [17, 13, 3.2],
      /** Impennaggi in coda (m²): verticale e orizzontale, e loro distanza dal baricentro. */
      coda: [6, 5, 8.6],
      /** Prontezza d'assetto: velocità desiderata per grado di errore, e rapidità con cui la si raggiunge. */
      assetto: 2.3,
      prontezza: 4.2,
      /** Velocità massima con cui cambia l'assetto richiesto, in gradi al secondo. */
      rapidita: 30,
      /** Pilota automatico: guadagno sulla velocità e sulla posizione. */
      frenaVelocita: 0.55,
      tienePosizione: 0.32,
      /** Assetti massimi in gradi: accelerare, frenare lasciando la leva, frenare tirandola, virata. */
      acceleraGradi: 18,
      frenaGradi: 14,
      tiraGradi: 26,
      virataGradi: 45,
      /** Velocità a leva tutta avanti, indietro e di lato, in m/s. */
      avanti: 69.4,
      indietro: 11,
      lato: 14,
      /** Salita e discesa massime, in m/s. */
      sale: 9,
      scende: 7,
      /** Accelerazione verticale massima, in m/s². */
      spintaVerticale: 4,
      /** Rotazione sul posto, in gradi al secondo. */
      ruota: 55,
    },

    ch47: {
      reggeKg: 25_000,
      potenza: 5_700,
      profilo: 480,
      carburante: 2_200,
      equipaggio: 350,
      inerzia: [265_000, 250_000, 50_000],
      ritardo: 0.22,
      rigidezza: 260_000,
      disco: 12,
      riferimento: 34,
      resistenza: [34, 26, 5.2],
      coda: [6, 5, 6],
      assetto: 1.35,
      prontezza: 2.5,
      rapidita: 13,
      frenaVelocita: 0.34,
      tienePosizione: 0.2,
      acceleraGradi: 13,
      frenaGradi: 13,
      tiraGradi: 22,
      virataGradi: 32,
      avanti: 66.7,
      indietro: 9,
      lato: 9,
      sale: 7,
      scende: 6,
      spintaVerticale: 2.6,
      ruota: 32,
    },
  },

  /** Corda del gancio baricentrico e cavo del verricello. */
  corda: {
    /** Allungamento con il peso massimo appeso (0,012 = 1,2%) e quanto si smorza il rimbalzo (1 = subito). */
    cede: 0.012,
    smorza: 0.35,
    /** Si piega sullo spigolo di un edificio solo se ci arriva poco alla volta: metri di strada in più, oltre i quali resta dritta. */
    spigolo: 0.25,
    /** Velocità massima, in m/s, e quanto in fretta parte e si ferma, in m/s². */
    velocita: 3,
    rampa: 3,
    /** Con il peso massimo appeso la velocità scende a questa frazione. */
    lentaConPeso: 0.45,
    /** Lunghezza minima con un carico appeso, in metri. */
    minima: 1.2,
    /** Peso del gancio vuoto in kg, e del gancio con l'imbracatura del verricello. */
    pesoGancio: 25,
    /** Entro quanti metri dal gancio un oggetto è a portata, e quanti secondi dura l'aggancio. */
    portata: 2.5,
    tempoAggancio: 0.8,
    /** Un oggetto che cade più veloce di così, in m/s, non si può agganciare. */
    cade: 3,
    /** Modalità assistita: quanto resta dell'oscillazione a ogni giro (0,5 = si dimezza). */
    restaAssistita: 0.5,
    /** Oltre il peso massimo di questa frazione il limitatore non lascia salire l'elicottero. */
    tolleranza: 1.05,
    /** Verricello del Seahawk: lunghezza in metri, peso massimo in kg, velocità, lunghezza minima con una persona appesa, spessore del cavo e peso di un metro. */
    verricello: { lunga: 75, massimo: 270, velocita: 2.2, pesoGancio: 8, minima: 0.4, spessore: 0.0064, pesoMetro: 0.14 },
    /** Lunghezza massima della corda del gancio, in metri, e a quanti metri si ferma quando si cala con un tocco solo. */
    lunga: 40,
    calaDaSola: 15,
    /** In volo il pulsante Sgancia va tenuto premuto per questi secondi, così un tocco per sbaglio non fa cadere il carico. A terra basta un tocco. */
    tieniPerSganciare: 0.5,
    /** Aspetto: punti in cui si piega, spessore in metri, peso di un metro in kg, quanto vibra da tesa (1 = normale). */
    nodi: 32,
    spessore: 0.044,
    pesoMetro: 1.1,
    vibra: 1,
    /** Quanto sventola in velocità con il gancio vuoto (0 = niente). */
    sventola: 7,
  },
  /** Recupero di una persona col verricello del Seahawk. */
  soccorso: {
    massa: 80,
    /** Dove aspetta: metri a est, metri a sud, prua in gradi. */
    posto: [-118, 62, 60],
    /** Appesa: giro su se stessa, in radianti al secondo. Sotto questa lunghezza di cavo volta la schiena alla cabina. */
    gira: 0.42,
    siGira: 4,
    /** L'addetto si toglie dalla soglia quando mancano questi metri di cavo; secondi per ogni suo spostamento. */
    lascia: 3.2,
    passo: 0.8,
    /** Secondi per salire a bordo e per scendere a terra. */
    aBordo: 3,
    /** In acqua: metri sotto la superficie, senza e con il giubbotto di salvataggio (è alta 1,75), e di quanti gradi il giubbotto la tiene sdraiata all'indietro. */
    immersa: [1.35, 1.25],
    sdraiata: 16,
    /** Colori di giacca e berretto delle tre persone: la prima è quella del piazzale. */
    abiti: [['#1a5aa3', '#bd3817'], ['#c99a14', '#24304a'], ['#2f6b47', '#8d8f8c']],
    /** Quanto si agita la mano di chi saluta, in metri, e quanti saluti al secondo. */
    saluto: 0.13,
    saluti: 1.15,
    /** Entro quanti metri si usa il modello completo; più lontano, quello leggero; oltre la seconda distanza, quello minimo. */
    dettaglio: 16,
    lontano: 60,
    /** Oltre questi metri una persona è meno di un puntino: non si disegna. */
    sparisce: 800,
  },
  /** Il Seahawk ripiegato appeso al Chinook: le cinghie si legano alla testa del rotore, come nei recuperi veri, e si riuniscono sul gancio a `apice` metri. Rispetto all'elicottero. */
  trasporto: {
    punti: [[0.3, 2.06, -0.35], [-0.3, 2.06, -0.35], [0.3, 2.06, 0.25], [-0.3, 2.06, 0.25]] as [number, number, number][],
    apice: 5.2,
  },
  carichi: {
    /** Quanto il soffio del rotore spinge i carichi vicini (1 = vero). */
    soffio: 1,
    /** Quanto girano su se stessi appesi: spinta delle raffiche e freno, da 0 a 1. */
    gira: 1,
    frenaGiro: 0.12,
    /** Forza del rilievo (assi, nervature, corteccia). */
    rilievo: 1,
    /** Spessore del contorno giallo che segnala l'oggetto a portata, in puntini dello schermo. */
    contorno: 3,
    /** Entro quanti metri si usa il modello completo; più lontano, quello leggero; oltre la seconda distanza, quello minimo. */
    dettaglio: 26,
    lontano: 240,
    /** Oltre questi metri non si disegnano proprio. */
    invisibili: 1400,
    /**
     * Lasciato a motori spenti, tocca terra piano ma corre ancora in avanti: striscia sulla base invece di inciampare e rotolare.
     * Discesa massima (m/s) perché valga, secondi, attrito, quanto resta dritto, e quanto contano i colpi dal basso (1 = tutti).
     */
    striscia: { discesa: 4, secondi: 7, attrito: 0.4, dritto: 5, colpi: 0.35 },
    /** Metri (e radianti) entro cui un oggetto posato si sta solo assestando: le sue cinghie restano ferme e non si ricalcolano. */
    assesta: 0.03,
    /** Quelli sul lato est del piazzale di casa: metri a est e a sud del suo centro, prua in gradi. */
    posti: {
      barile: [33, 24, 0],
      cassa: [33, 15, 12],
      rete: [33, 5, 0],
      tronchi: [34, -7, 74],
      aereo: [37, -26, 250],
      auto: [45, 23, 200],
      fuoristrada: [46, 11, 188],
      masso: [45, -1, 40],
      container: [48, -15, 90],
      camion: [60, 20, 182],
      containerPieno: [62, 2, 4],
      caccia: [62, -24, 236],
    },
    /** Quelli sparsi per la mappa: cosa, x, z (metri dal centro della mappa) e prua. Il nome serve a ritrovarli nei salvataggi. */
    sparsi: {
      'gommone-porto': ['gommone', -531, 986, 24],
      'rete-porto': ['rete', -521, 1001, 0],
      'barile-porto': ['barile', -517, 996, 0],
      'container-porto': ['container', -526, 936, 0],
      'containerPieno-porto': ['containerPieno', -517, 936, 0],
      'cassa-faro': ['cassa', -2808, -377, 15],
      'barile-faro': ['barile', -2812, -373, 0],
      'gommone-faro': ['gommone', -2806, -428, 75],
      'autobus-paese': ['autobus', 308, -719, 90],
      'furgone-paese': ['furgone', 319, -690, 200],
      'auto-paese': ['auto', 312, -688, 185],
      'tronchi-bosco': ['tronchi', 1680, -640, 78],
      'tronchi-segheria': ['tronchi', 1690, -630, 96],
      'fuoristrada-deserto': ['fuoristrada', 3526, 3226, 130],
      'camion-deserto': ['camion', 3444, 3240, 62],
      'barile-deserto': ['barile', 3551, 3243, 0],
      'masso-montagna': ['masso', 2737, -2594, 20],
      'masso-gola': ['masso', 2572, -1874, 70],
      'barile-rifugio': ['barile', 2722, -2603, 0],
    },
  },
  /** Missioni e addestramento: i valori normali dei passi (`src/missioni/dati.ts` può cambiarli uno per uno) e il voto. */
  missioni: {
    /** Raggio del cerchio, e di quello attorno a un oggetto o a una persona da raggiungere, in metri. */
    raggio: 12,
    raggioOggetto: 4,
    raggioPersona: 3,
    /** "Resta fermo": secondi, velocità massima in m/s e altezza massima dal suolo. */
    secondi: 3,
    fermo: 1.3,
    altezza: 40,
    /** Gradi entro cui il muso guarda il segnale. */
    prua: 12,
    /** Si consiglia di frenare quando mancano questi secondi al cerchio. */
    frenata: 5,
    /** Voto per la precisione: errore medio, come parte del raggio, per tre stelle e per due. */
    precisione: { bene: 0.4, medio: 0.7 },
    /** Gradi di inclinazione del cavo, con una persona appesa, che valgono l'errore massimo. */
    cavoStorto: 34,
    /** Danni al carico che costano una sola stella. */
    danniLievi: 0.25,
    /** Ripartenza dal punto di controllo: altezza minima dal suolo, e metri d'aria sotto il carico appeso. */
    ripartenza: { altezza: 12, sottoCarico: 6 },
    /**
     * Segnale nel mondo. Colonna di luce: altezza, larghezza in metri, e quanta parte della distanza resta larga da lontano perché si veda.
     * Attorno al cerchio una parete sfumata, alta una parte del raggio tra un minimo e un massimo. Forza della luce di giorno e di notte.
     */
    segnale: { alto: 300, largo: 1.1, lontano: 0.011, parete: [0.2, 1.3, 14], giorno: 4, notte: 1.4 },
    /** Un carico è perso quando è sotto il pelo dell'acqua di questi metri. */
    affonda: 2.5,
    /** Quando il vento cambia a metà missione: secondi con cui rinforza o gira. */
    cambiaVento: 6,
    /** Dopo l'ultimo passo: secondi per godersi l'arrivo prima del voto. */
    respiro: 2.6,
    /** La radio reagisce: danni al carico in un colpo, gradi e secondi di corda storta, metri da terra a cui dire "ci sei". */
    radio: { colpo: 0.04, storta: 24, storta_per: 1.5, sopra: 7, pausa: 7 },
  },
  /** Scritte del volo, una alla volta: secondi che un messaggio o la radio aspettano mentre c'è un pericolo, prima di lasciar perdere. */
  scritte: { attesa: 3.5 },

  /** Mappa a schermo intero. Le grandezze sono in punti dello schermo per metro di terreno. */
  mappa: {
    /** Appena aperta, attorno all'elicottero; e il massimo ingrandimento. */
    apertura: 0.13,
    massimo: 0.9,
    /** Da quale ingrandimento si vedono gli oggetti da sollevare, e i loro nomi. */
    oggetti: 0.1,
    nomi: 0.4,
    /** Col controller: velocità del cursore in punti al secondo, e dello zoom. */
    cursore: 620,
    zoom: 1.5,
    /** Entro questi metri la destinazione è raggiunta. */
    arrivo: 60,
  },
  /** Leve a schermo e tastiera. */
  comandi: {
    /** Parte centrale della leva che non fa nulla (0,04 = 4% della corsa). */
    zonaMorta: 0.04,
    zonaMortaRotazione: 0.12,
    /** Quanto il centro della leva è più fine dei bordi: 0 = lineare, 1 = tutto cubico. */
    progressiva: 0.6,
    /** Corsa delle leve in punti, e corsa verticale della leva sinistra nella modalità realistica. */
    corsa: 70,
    corsaCollettivo: 105,
    /** Con tastiera e controller, in realistica: quanto cambia il collettivo al secondo a fondo corsa. */
    collettivoAlSecondo: 0.45,
    /** Zona in cui la leva risponde al pollice, in punti attorno al suo posto: verso il centro dello schermo e verso l'alto. */
    zona: { dentro: 215, su: 175 },
    /** Posto delle leve, in frazioni dello schermo (la destra è allo specchio). */
    posto: { x: 0.125, y: 0.77 },
    /** Dove stanno i numeri degli strumenti: a che altezza (frazione dello schermo), quanti punti sopra e sotto, e fin dove arrivano dal centro. */
    numeri: { cima: 0.4, sopra: 36, sotto: 150, larghi: 352 },
    /** Comandi fini: quanto resta di ogni comando (0,4 = 40%). */
    fini: 0.4,
    /** Con l'hovering acceso la velocità richiesta non supera questi m/s. */
    hoveringMassimo: 4.5,
    /** In realistica, con l'hovering acceso, non si scende da fermi più in fretta di così (m/s): oltre c'è l'anello di vortice. */
    hoveringScende: 2.8,
  },

  /** Controller Xbox (e simili). Ciò che si può cambiare anche dal menu parte da qui. */
  controller: {
    /** Parte centrale delle levette e inizio corsa dei grilletti che non fanno nulla, e punto da cui il comando è già pieno. */
    mortaLevette: 0.1,
    mortaGrilletti: 0.03,
    fineCorsa: 0.97,
    /** Schema Simulatore: chi sale non deve ruotare per sbaglio, quindi i due assi della levetta sinistra hanno un corridoio a testa. */
    corridoio: 0.12,
    /** LB e RB sono tasti: secondi perché la rotazione cresca del tutto, e perché torni a zero. */
    rotazioneSale: 0.25,
    rotazioneCala: 0.15,
    /** Lo stesso per sali e scendi, se si mettono su un tasto che non è un grilletto. */
    salitaTasto: 0.25,
    /** Tocco breve: si rilascia entro questi secondi. Il cerchio che si riempie compare poco dopo aver premuto. */
    breve: 0.35,
    cerchio: 0.2,
    /** Secondi di "tieni premuto" per ogni azione. */
    tempi: { emergenza: 0.8, cambia: 1, motore: 1, pieghe: 1, faro: 0.6, ruota: 0.35, zoom: 0.35 } as Partial<Record<string, number>>,
    /** Spegnere i motori in volo (solo in Realistica) chiede più tempo. */
    motoreInVolo: 2,
    /** Corda con la croce: parte a questa frazione della velocità, e dopo tot secondi accelera fino al massimo. */
    corda: { lenta: 0.35, dopo: 0.5, accelera: 0.4 },
    /** Ruota delle azioni: velocità del gioco finché è aperta, e quanto va spinta la levetta per scegliere. */
    ruota: { rallenta: 0.2, soglia: 0.5 },
    /** Telecamera con la levetta: giro e altezza in radianti al secondo, zoom (più alto = più rapido). */
    telecamera: { giro: 2.1, alto: 1.2, zoom: 1.3 },
    /** Faro orientato con la levetta: gradi al secondo. */
    faro: 42,
    /** Modalità foto: metri al secondo di lato e in verticale, gradi al secondo di inclinazione, zoom. */
    foto: { muovi: 9, sale: 5, inclina: 30, zoom: 0.8 },
    /** Menu: spinta della levetta che sposta la selezione, attesa prima di ripetere, intervallo tra una voce e l'altra (secondi), scorrimento (punti al secondo). */
    menu: { soglia: 0.55, attesa: 0.4, ripeti: 0.11, scorre: 1100 },
    /** Vetrina: radianti al secondo e zoom. */
    vetrina: { giro: 1.7, alto: 1, zoom: 1.1 },
    /** Spinta della levetta che vale come "sto usando il controller". */
    uso: 0.3,
    /** iPadOS può togliere il focus alla pagina: dopo questi secondi senza sentire più il controller, pausa. */
    silenzio: 1,
    /** Dopo questi secondi di pausa lo schermo può di nuovo spegnersi da solo. */
    pausaLunga: 120,
    /** Scosse leggere al posto della vibrazione, da 0 a 1. */
    scosse: { aggancio: 0.07, tesa: 0.12, sovraccarico: 0.1 },
  },

  /** Avviso di terreno vicino: metri di margine, secondi di preavviso scendendo e andando avanti, discesa e velocità sotto cui non serve. */
  terrenoVicino: { margine: 4, scendendo: 2.6, avanti: 5, discesa: 4.5, velocita: 14 },

  /** Suoni: tutti calcolati al momento, nessun file. Frequenze in Hz, tempi in secondi; le forze sono relative tra loro. */
  suoni: {
    /** Forza di tutto l'insieme, e tetto che il suono non supera mai (1 = massimo degli altoparlanti). */
    livello: 0.62,
    tetto: 0.89,
    /** Quanti secondi di suono si preparano in anticipo: di più = nessuno scatto quando l'iPad è impegnato, ma il suono arriva più tardi. */
    anticipo: 0.02,
    /** Mentre suona un avviso l'elicottero si abbassa: 0 = per niente, 5 = circa della metà. */
    spazioAgliAvvisi: 3.5,
    /** Forza di ogni suono dell'ambiente. */
    ambiente: { riva: 0.3, largo: 0.12, vento: 0.3, fischio: 0.1, bosco: 0.06, pioggia: 0.12, paese: 0.1, campana: 0.5, gabbiani: 0.6, sirena: 0.5, tuono: 0.8, torrente: 0.1, notte: 0.03 },
    /** Metri entro cui l'elicottero si sente a piena forza, e a cui turbina e acuti si dimezzano: più lontano restano solo i colpi delle pale. */
    vicino: 26,
    turbinaMetri: 130,
    acutiMetri: 70,
    /** In cabina: frequenza oltre la quale le pareti fermano il suono con le porte chiuse e aperte, ingranaggi sulla testa, e quanto trapela comunque. */
    cabina: { chiusa: 620, aperta: 5200, ingranaggi: 0.85, perdite: 0.13 },
    /** Aria che scorre sulla fusoliera, e aria del rotore che batte a terra. */
    ventoFusoliera: 0.42,
    soffioTerra: 0.2,

    /**
     * Voce di ogni elicottero. Per ogni rotore: colpo basso, colpo medio e schiocco (nota e forza), soffio dopo il colpo (nota di partenza, nota di arrivo, forza),
     * quanto dura il soffio, distanza tra i due schiocchi, quanto schiocca sempre, risonanza (nota, strettezza, forza), pale non proprio uguali, sfasamento in passaggi di pala.
     */
    seahawk: {
      pale: 4,
      rotori: [
        { giri: 258, tonfo: [98, 0.5], botta: [205, 0.42], secco: [520, 0.34], soffio: [1900, 480, 2.1], dura: 0.016, doppio: 0.0095, sempre: 0.05, corpo: [150, 2.2, 0.35], lame: [1, 0.93, 1.05, 0.98], sfasa: 0 },
      ],
      /** Rotore di coda: 4 pale a 1.190 giri, un ronzio a 79 Hz e le sue armoniche. */
      coda: { giri: 1190, pale: 4, forza: 0.13, armoniche: [0.55, 1, 0.85, 0.6, 0.42, 0.3, 0.2, 0.14] },
      /** Turbine T700: fischi alti (nota a regime, forza), fiato d'aria e rombo degli scarichi (nota, forza). */
      turbina: { note: [[745, 0.024], [2480, 0.045], [3710, 0.022], [5920, 0.009]], fiato: 0.13, fiatoNota: 3900, rombo: [560, 0.75] },
      /** Denti degli ingranaggi: 228 denti a 4,3 giri al secondo fanno circa 980 Hz. */
      trasmissione: [[980, 0.05], [1961, 0.022], [2940, 0.012], [312, 0.03]],
      cabina: [118, 1.6, 0.55],
    },
    ch47: {
      pale: 3,
      rotori: [
        { giri: 225, tonfo: [78, 0.72], botta: [158, 0.5], secco: [360, 0.4], soffio: [1250, 320, 2.2], dura: 0.027, doppio: 0.0125, sempre: 0.12, corpo: [112, 2.6, 0.5], lame: [1, 0.95, 1.04], sfasa: 0 },
        // quello dietro taglia l'aria smossa dal primo: più secco, sempre
        { giri: 225, tonfo: [90, 0.58], botta: [182, 0.52], secco: [430, 0.5], soffio: [1600, 380, 1.9], dura: 0.022, doppio: 0.0125, sempre: 0.34, corpo: [128, 2.4, 0.4], lame: [1.03, 0.96, 1], sfasa: 0.5 },
      ],
      coda: null,
      /** Turbine T55: più grandi e lente, un ululato più basso e molto rombo. */
      turbina: { note: [[318, 0.05], [1590, 0.055], [2230, 0.03], [3820, 0.009]], fiato: 0.09, fiatoNota: 2700, rombo: [370, 0.95] },
      trasmissione: [[398, 0.05], [1455, 0.045], [2910, 0.014], [225, 0.035]],
      cabina: [86, 1.8, 0.7],
    },
  },

  incidente: {
    /** Secondi prima che lo schermo si oscuri, e durata della dissolvenza. */
    attesa: 3.2,
    dissolvenza: 0.7,
    /** Quanta velocità conservano le pale che si staccano (1 = tutta). */
    slancio: 0.35,
  },

  telecamere: {
    /** Campo visivo verticale in gradi: esterna, abitacolo e portellone. */
    campoVisivo: 46,
    campoInterno: 62,
    /** Dall'abitacolo, di quanti gradi si guarda in basso all'inizio: abbastanza da leggere gli strumenti. */
    abbassaInterno: 11.5,
    /** Distanza dalla fusoliera, in metri, ed elevazione in gradi. */
    distanza: { seahawk: 27, ch47: 33 },
    elevazione: 11,
    /** Vista dal gancio: metri davanti all'uscita della corda. */
    gancioAvanti: 0.9,
    /** Vista dal verricello: metri a destra, in alto e indietro rispetto all'uscita del cavo. */
    verricello: [0.75, 0.05, -0.15] as [number, number, number],
    /** Con la corda calata l'esterna si allontana: metri in più per ogni metro appeso, e quanto guarda più in basso. */
    allarga: 1.1,
    /** Se un edificio copre l'elicottero la telecamera esterna si avvicina, ma mai a meno di questi metri. */
    vicinissima: 9,
    segueCarico: 0.5,
    /** Sopra un punto da raggiungere l'esterna sale e guarda in basso, per tenerlo in vista: gradi in più, quanto si allontana (0,4 = 40% in più), quanto guarda verso terra (0 = solo l'elicottero, 1 = solo il suolo), e tra quali metri di altezza e di distanza. */
    guardaMeta: { gradi: 34, allarga: 0.4, giu: 0.4, altezza: [5, 30], distanza: [90, 35] },
    /** Secondi di ritardo dietro alla posizione e alla prua. */
    ritardo: 0.045,
    ritardoPrua: 0.45,
    /** Ampiezza della vibrazione in cabina, in metri. */
    vibrazione: 0.0035,
    /** Tremito della fusoliera visto da fuori, in metri: in hovering, attorno ai 35 km/h, in crociera veloce, con il massimo carico appeso. */
    tremito: { fermo: 0.0022, traslazione: 0.005, veloce: 0.0035, carico: 0.003 },
    /** Durata massima di un'inquadratura cinematica, in secondi. */
    durataFissa: 10,
  },

  /** Aspetto dei rotori in movimento. */
  rotori: {
    /** Gradi di cui le pale si raddrizzano passando da ferme a regime, e gradi di cono in più a pieno carico. */
    pendenza: 2.6,
    cono: 5,
    /** Tra questi giri (1 = regime) le pale lasciano il posto al disco sfocato. */
    sfocaDa: 0.3,
    sfocaA: 0.62,
    /** I pezzetti del mozzo più lontani di così dal centro (metri) sono bulloni delle pale: spariscono con loro. */
    bulloni: 0.72,
    /** Tempo di scatto simulato, in secondi: più lungo = scia più larga. */
    otturatore: 0.009,
    /** Quanto si addensa il disco visto di taglio: più piccolo = più scuro (tra 0,1 e 1). */
    taglio: 0.34,
    /** Gradi di inclinazione dello stabilizzatore del Seahawk da fermo. */
    stabilizzatore: 34,
    /** Distanza dal centro del rotore alla cerniera di ripiegamento delle pale del Seahawk, in metri. */
    cerniera: 0.72,
    /** Larghezza delle pale in metri. */
    corda: { seahawk: 0.53, seahawkCoda: 0.25, ch47: 0.81 },
    /** Distanza dal centro del rotore alla cerniera su cui la pala si alza e si abbassa, in metri. */
    battimento: { seahawk: 0, ch47: 0.285 },
    /**
     * Aste e piatti oscillanti del Chinook: gradi di passo delle pale tra collettivo giù e su, e gradi di passo ciclico per ogni grado di disco inclinato.
     * asta = dove l'asta di comando si aggancia alla pala: metri lungo la pala, e davanti al suo asse (come in tools/blender/chinook.py).
     */
    passo: { collettivo: 13, ciclico: 1.2, asta: [0.42, 0.27] },
  },

  /** Portellone, rampa, ripiegamento, luci, piloti e strumenti. */
  impianti: {
    /** Secondi per aprire il portellone e per ripiegare pale e coda. */
    portellone: 2.6,
    ripiega: 20,
    /** Secondi per la rampa e per la porta anteriore del Chinook, e di quanti gradi si muovono: la rampa per chiudersi, le due metà della porta per aprirsi. */
    rampa: 8,
    porta: 3,
    gradiRampa: 30,
    gradiPorta: { bassa: 150, alta: 90 },
    /** Oltre questa velocità, in km/h, portellone, rampa e porta non si aprono. */
    portelloneMassimo: 180,
    /** Ripiegamento, in gradi: quanto divergono dalla coda le pale davanti e dietro, quanto si alzano, quanto stanno di taglio. */
    pale: { destra: { davanti: 4, dietro: -2 }, sinistra: { davanti: 1.5, dietro: -5 }, alzaDavanti: 4, alzaDietro: 0.6, taglio: 74 },
    coda: 154,
    semiali: 88,
    /** Di quanto scorre il portellone per chiudersi, in metri. */
    corsaPortellone: 1.04,
  },

  luci: {
    /** Luminosità delle lampade e degli aloni; 1 = appena visibili di giorno. */
    lampade: 60,
    alone: 1,
    /** Lampeggiante rosso: lampi al minuto e durata di un lampo in secondi. */
    lampi: 48,
    lampo: 0.11,
    /** Faro di atterraggio: forza, apertura in gradi, portata in metri, inclinazione verso il basso in gradi. */
    faro: { forza: 14_000, apertura: 15, portata: 420, inclinazione: 24, alzaInVolo: 14 },
    /** Di quanti gradi il pilota può girarlo: ai lati, verso l'alto e verso il basso. */
    mira: { lati: 70, su: 22, giu: 55 },
    /** Luminosità degli strumenti dell'abitacolo. */
    strumenti: 1.6,
    /** Luci del vano di carico del Chinook: quanto illuminano pareti e pavimento, e quanto si vedono accese le plafoniere. */
    vano: 13,
    plafoniere: 60,
  },

  piloti: {
    /** Gradi di cui girano la testa: nella direzione della virata, e guardandosi attorno da fermi. */
    virata: 38,
    curiosi: 26,
    /** Secondi per girare la testa. */
    ritardo: 0.32,
    /** Dall'abitacolo il proprio petto si scosta dagli occhi almeno di tanto, in metri: guardando in basso si vedono braccia e gambe. */
    busto: 0.3,
  },

  /** Vernice, vetri e sporco degli elicotteri. */
  aspetto: {
    /** Larghezza di un filo della stoffa dei sedili del Seahawk, in metri: si vede solo da vicino. */
    filo: 0.0022,
    /** Quanto la vernice riflette di sbieco (0 = velluto, 1 = plastica) e quanto è chiara rispetto al disegno originale. */
    riflesso: 0.4,
    tinta: { seahawk: 0.78, ch47: 0.38 },
    /** Le pale del Chinook, più scure e senza lucido: al sole basso sembravano color sabbia. */
    tintaPale: 0.65,
    /** Lo stesso per plancia, sedili e pannelli dell'abitacolo. */
    tintaAbitacolo: 0.62,
    /** Lo stesso per cruscotto, consolle e pannello sul soffitto del Chinook. */
    tintaPlancia: 1.9,
    /** Luce del sole che rimbalza dal suolo sulla pancia e sui fianchi in ombra (0 = niente). */
    rimbalzo: { seahawk: 0.7, ch47: 2.2 },
    /** Luce del cielo sulla vernice (1 = quella vera). Il verde del Chinook è così scuro che in ombra diventava nero. */
    luceCielo: { seahawk: 1, ch47: 3.9 },
    /** Forza del rilievo di pannelli e rivetti. */
    rilievo: 0.75,
    /** Spigoli consumati e sporco, da 0 a 1. */
    usura: 0.75,
    sporco: 0.75,
    /** Vetri: quanto scuriscono ciò che c'è dietro e quanto riflettono di fronte. */
    vetroScuro: 0.2,
    vetroRiflesso: 0.075,
    /** Quanta luce del cielo arriva nel vano di carico e in cabina di pilotaggio (1 = come all'aperto). */
    luceCabina: 0.5,
    luceAbitacolo: 0.8,
    /** Distanze, in metri, oltre cui si usano i modelli più leggeri. */
    leggero: [38, 130],
    /** Oltre questa distanza si disegna solo la sagoma: fusoliera e pale. */
    sagoma: 420,
    /** Oltre questa distanza, in metri, non si disegnano levette e lampadine e i piloti non fanno ombra: sono più piccoli di un puntino. */
    minuto: 18,
  },

  mare: {
    /** Acqua sotto il rotore: altezza dei cerchi, quanto si imbianca il centro, quanto schiuma la corona attorno. */
    rotore: { cerchi: 0.5, centro: 0.6, corona: 0.8 },
    /** Quanto sono alte le onde per ogni scelta: 1 = onde di circa un metro tra cavo e cresta. */
    scelte: { calmo: 0.3, mosso: 1, agitato: 1.9, tempesta: 3.2 },
    /** Onde alzate dal cattivo tempo, per ogni m/s di vento. */
    colVento: 0.13,
    /** Secondi con cui il mare cambia quando si sceglie altro. */
    cambia: 5,
    /** Quanto resta delle onde proprio a riva. */
    riva: 0.12,
    /** Metri di fondale oltre i quali non si vede più il fondo. */
    opaca: 13,
    /** Quanto l'acqua assorbe la luce a ogni metro. */
    torbida: 0.3,
    /** Lato della cella più piccola dell'acqua, in metri, celle per riquadro, livelli e distanza del primo livello. */
    passo: 0.625,
    foglia: 16,
    livelli: 13,
    dettaglio: 58,
    /** Specchio d'acqua riparato dal molo: centro, raggio in metri e quanto le onde si calmano. */
    porto: { x: -690, z: 900, raggio: 210, calma: 0.8 },
    /** Quanto dondolano di lato le barche, in radianti. */
    dondolio: 0.028,
  },

  vento: {
    /** Da dove soffia di solito, in gradi: 0 = nord, 270 = ovest, dal mare. */
    da: 270,
    /** Quanto le raffiche cambiano la velocità media (0,35 = ±35%) e ogni quanti secondi. */
    raffiche: 0.35,
    periodoRaffiche: 7,
    /** Di quanti gradi gira il vento durante una raffica. */
    rotazioneRaffiche: 14,
    /** Finestra, in metri, su cui il vento "sente" il rilievo, e quota a cui smette di sentirlo. */
    scalaRilievo: 45,
    altezzaRilievo: 130,
    /** Velocità a 10 m dal suolo per le tre scelte del menu, in m/s. */
    scelte: { calmo: 0, leggero: 4, forte: 10 },
    /** Isolotto: raffiche in più rispetto a terra, entro quanti metri, e scossoni dietro il faro (in Realistica; in Assistita ne resta una parte). */
    isolotto: { raffiche: 0.45, raggio: 320, scossoni: 0.55, assistita: 0.3 },
  },

  /** Aria spinta a terra dai rotori: vale per polvere, erba, acqua, persone e bandiere. */
  scia: {
    /** Fin da quale altezza la scia si sente a terra, in diametri del rotore. */
    tocca: 1.5,
    /** Chinook: quanto l'aria esce più forte dai lati che da davanti e dietro (0,3 = ±30%). */
    lati: 0.3,
    /** Il bordo che si arrotola: distanza dal centro, altezza e larghezza in raggi del rotore, forza rispetto al vento a terra, e quanto si stacca dal suolo. */
    rotolo: { dove: 2, alto: 0.5, largo: 0.5, forza: 0.5, alza: 0.09 },
  },

  /** Polvere, neve e spruzzi che il rotore alza da terra. */
  polvere: {
    /** Quante nuvole e quanti veli bassi al massimo, e quanti granelli. */
    nuvole: 280,
    veli: 150,
    granelli: 30_000,
    /** Vita delle nuvole e dei veli in secondi (minima e massima). */
    vita: [5, 12],
    vitaVeli: [0.9, 1.9],
    /** Raggio appena nate e quanto crescono al secondo, in metri. */
    nasce: 1.7,
    cresce: 1.5,
    /** Metri quadri che una nuvoletta basta a coprire: più alto = polvere più fitta. Divisi tra foschia continua e grumi disegnati. */
    foschia: 8.5,
    grumi: 44,
    /** Quanto splende sotto il sole e quanto sotto il cielo. */
    luceSole: 0.47,
    luceCielo: 0.37,
    /** Quanto si accende nel fascio del faro, e quanta luce del cielo resta di notte: meno luce diffusa = fascio più netto. */
    luceFaro: 0.8,
    notte: 0.4,
    /** Grumi nella foschia: differenza tra dove è fitta e dove è rada (0-1), e quanto si stacca il lato in luce da quello in ombra. */
    contrasto: 0.7,
    rilievo: 2.6,
    /**
     * Vista da lontano la nuvola si gonfia in grandi volute, e il bordo rado svanisce tra l'una e l'altra.
     * `metri` = distanza a cui comincia e a cui è completo; `largo` = quattro volute, in metri; `morde` = fittezza (1/m) sotto cui il bordo si strappa;
     * `sposta` = metri di cui le volute piegano il contorno.
     */
    daLontano: { metri: [70, 130], largo: 95, morde: 0.02, sposta: 34 },
    /** Quanta luce lascia passare di lato: più alto = lato in ombra più scuro. */
    ombra: 1.4,
    /** Turbolenza che rimescola le nuvole, rispetto alla velocità dell'aria lì attorno. */
    turbina: 0.2,
    /** Quanto resta sospesa: metri al secondo verso l'alto fuori dalla scia. */
    sale: 0.45,
    /** Secondi in cui i segni soffiati sulla sabbia si cancellano. */
    segni: 60,
    /**
     * Che cosa si alza da ogni terreno. `quanta` = da 0 a 1; `soglia` = vento a terra da cui comincia (m/s);
     * `alta` = quanto sale rispetto alla sabbia; `colore` = tinta della polvere (sRGB); `grani` = che cosa vola via rasoterra e quanto.
     */
    superfici: {
      sabbia: { quanta: 1, soglia: 5, alta: 1, colore: 0xd8b887, grani: 'sabbia', quanti: 0.75 },
      terra: { quanta: 0.55, soglia: 6, alta: 0.7, colore: 0xb0906a, grani: 'sassolini', quanti: 0.35 },
      secca: { quanta: 0.24, soglia: 7, alta: 0.55, colore: 0xb9a37a, grani: 'fili', quanti: 0.45 },
      erba: { quanta: 0.05, soglia: 9, alta: 0.5, colore: 0xa39a78, grani: 'fili', quanti: 0.3 },
      sottobosco: { quanta: 0.07, soglia: 8, alta: 0.6, colore: 0x8d7c5c, grani: 'foglie', quanti: 0.3 },
      neve: { quanta: 0.95, soglia: 4.5, alta: 1.05, colore: 0xf4f7fb, grani: 'neve', quanti: 1 },
      roccia: { quanta: 0.09, soglia: 9, alta: 0.4, colore: 0x9d968a, grani: 'sassolini', quanti: 0.16 },
      ghiaia: { quanta: 0.2, soglia: 8, alta: 0.45, colore: 0xada596, grani: 'sassolini', quanti: 0.45 },
      fango: { quanta: 0.05, soglia: 10, alta: 0.4, colore: 0x8a7558, grani: 'sassolini', quanti: 0.12 },
      asfalto: { quanta: 0.05, soglia: 8, alta: 0.35, colore: 0xb5ab9a, grani: 'carta', quanti: 0.004 },
      cemento: { quanta: 0.05, soglia: 8, alta: 0.35, colore: 0xb8b0a2, grani: 'carta', quanti: 0.004 },
      acqua: { quanta: 0.22, soglia: 8, alta: 0.55, colore: 0xf2f6f8, grani: 'gocce', quanti: 0.9 },
    },
  },

  /** Aria calda e fumo dietro gli scarichi dei motori. */
  scarichi: {
    /** Metri di getto caldo che si vedono tremolare, e raggio in fondo. */
    lungo: 7,
    largo: 0.95,
    /** Quanto si sposta lo sfondo, in metri. */
    trema: 0.035,
    /** Velocità del getto alla bocca, in metri al secondo. */
    getto: 22,
    /** All'accensione: sbuffi al secondo, quanto coprono, quanto durano, e fino a quale frazione dei giri escono. */
    sbuffi: 7,
    fumo: 0.06,
    vitaFumo: 3.2,
    fumoFinoA: 0.3,
  },

  /** Disegno del terreno: riquadri che si dividono in quattro avvicinandosi. La forma viene da `npm run mondo`, i luoghi da `src/world/luoghi.json`. */
  terreno: {
    /** Celle per lato del riquadro più piccolo (una cella = 5 metri) e numero di livelli: il più grosso copre 2.560 metri. */
    foglia: 16,
    livelli: 6,
    /** Fino a quanti metri si usa il dettaglio massimo; ogni livello più grosso arriva al doppio. */
    dettaglio: 600,
    /** Quanto sono chiare le superfici: 1 = come nelle foto di partenza. */
    chiarezza: 0.42,
  },

  /** Alberi e cespugli. Le piante vengono da `npm run piante`, i posti da `npm run mondo`. */
  piante: {
    /** Fino a quanti metri si usa il modello completo, e fino a quanti quello leggero: oltre, ogni pianta è una foto. */
    vicino: 55,
    lontano: 190,
    /** Metri in cui il modello si scioglie nella foto. */
    passaggio: 28,
    /** Quanto sono chiare le foglie (1 = come nelle foto di partenza) e quanto il sole le attraversa in controluce. */
    chiarezza: 0.48,
    controluce: 0.05,
    /** Le foto da lontano non hanno le ombre di una fronda sull'altra: si scuriscono un po' per pareggiare il modello. */
    lontaneChiare: 0.85,
    /** Non si disegna più ciò che appare più piccolo di così: altezza divisa per distanza. */
    minuscola: 0.0022,
    /** Quale versione rimpicciolita della foto usare: più alto = più sfocata e più stabile. */
    nitidezza: 0.11,
    /** Entro quanti metri dall'elicottero tronchi e chiome sono solidi. */
    solidi: 70,
  },

  /** Ciuffi d'erba, solo vicino alla telecamera. */
  erba: {
    /** Fino a quanti metri crescono, e ogni quanti metri ce n'è uno. Se l'iPad fatica se ne disegnano meno (`qualita`). */
    raggio: 46,
    distanza: 0.58,
    chiarezza: 0.6,
  },

  /** Edifici, strade e mezzi. */
  edifici: {
    /** Quanto sono chiari muri, tetti e vernici: 1 = il colore scritto nel codice, in pieno sole abbaglia. */
    chiarezza: 0.6,
    /** Forza della luce del faro su mare e rocce, di notte, e secondi per un giro della lanterna. */
    faro: 14,
    giroFaro: 11,
  },

  /** Auto, camion e corriera sulle strade, mezzi di servizio in aeroporto. */
  traffico: {
    /** Quante auto su ogni strada: litoranea, paese-aeroporto, porto-aeroporto. */
    auto: { costa: 13, est: 8, porto: 6 },
    /** Velocità massima in m/s: fuori paese, in paese, sullo sterrato e in aeroporto. */
    strada: 19,
    paese: 9,
    sterrata: 7,
    aeroporto: 4,
    /** Quanto frenano, in m/s², e fin dove si vedono, in metri. */
    frenata: 4,
    vista: 2200,
  },

  gabbiani: {
    /** Quanti sull'isolotto e quanti in volo sul porto. */
    isolotto: 40,
    porto: 10,
    /** A quanti metri dall'elicottero si alzano in volo, e fin dove si vedono. */
    paura: 150,
    vista: 1100,
  },

  /** La persona sulla piazzola dell'isolotto. */
  segnalatore: {
    /** A quanti metri si gira verso l'elicottero e lo saluta, e a quanti comincia a guidarlo. */
    vede: 420,
    guida: 130,
    /** Metri dal centro della piazzola entro cui fa segno di scendere. */
    centro: 2.2,
    vista: 900,
  },

  /** Persone a terra che salutano, in metri: da dove si vedono, da dove salutano (con due braccia se lontano, in missione), sotto quanto si riparano e basta. Salutano per tanti secondi ogni tanti. */
  persone: { vista: 380, vede: 300, chiama: 70, zitto: 16, per: 4.5, ogni: 7 },

  confini: {
    /** A quanti metri dal bordo della mappa compare l'avviso, e da dove una mano invisibile riporta indietro. */
    avviso: 700,
    ritorno: 260,
  },

  disegno: {
    /** Risoluzione rispetto ai punti dello schermo: 2 = piena su iPad, 1,5 = consigliata. */
    risoluzione: 1.5,
    /** In volo si adatta da sola tra questi limiti, un passo alla volta. */
    risoluzioneMinima: 1,
    risoluzioneMassima: 2,
    passoRisoluzione: 0.125,
    /** Distanza minima e massima visibile, in metri. */
    vicino: 0.1,
    lontano: 25_000,
    /** Apertura verticale della telecamera, in gradi. */
    campoVisivo: 38,
    /** Luminosità generale dell'immagine. */
    esposizione: 0.15,
  },

  /** Che cosa cede, e quando, se l'iPad scalda e rallenta: prima la risoluzione (vedi `disegno`), poi erba e granelli, infine 30 fotogrammi costanti. L'ombra dell'elicottero mai. */
  qualita: {
    /** Parte dei fotogrammi in ritardo, in un secondo e mezzo: oltre `molti` si scende subito, oltre `pochi` se succede due volte di fila. */
    molti: 0.25,
    pochi: 0.07,
    /** Millisecondi della scheda video: sopra `pieno` non ha più margine, sotto `libero` può fare di più (un fotogramma ne ha 16,7). */
    pieno: 13,
    libero: 10,
    /** Quanta erba e quanti granelli restano al minimo, a passi di quanto, e in quanti secondi svaniscono. */
    abbondanzaMinima: 0.5,
    passoAbbondanza: 0.125,
    sfuma: 2.5,
    /** Secondi con tutto al minimo prima di passare a 30 fotogrammi costanti. */
    primaDeiMezzi: 6,
    /** Secondi prima di riprovare una qualità che non reggeva; raddoppiano ogni volta che ci ricasca, fino al massimo. */
    attesa: 60,
    attesaMassima: 480,
  },

  /** La scheda video si interrompe (memoria piena, app in secondo piano a lungo): il gioco riparte da solo. */
  guasto: {
    /** Secondi da aspettare prima di riprovare, moltiplicati per il numero del tentativo, e quanti tentativi. */
    attesa: 0.6,
    tentativi: 5,
    /** Più di `massimo` interruzioni entro tanti secondi: c'è qualcosa di serio, meglio dirlo. */
    massimo: 4,
    entro: 240,
  },

  cielo: {
    /** Ora di partenza: 17:30, luce calda e ombre lunghe. */
    oraIniziale: 17.5,
    /** Latitudine del luogo e inclinazione stagionale del sole, in gradi. */
    latitudine: 43,
    declinazione: 5,
    /** Ora in cui il sole è più alto. */
    mezzogiorno: 13.25,
    /** Velo di foschia attorno al sole e all'orizzonte. */
    foschia: 0.005,
    /** Azzurro del cielo: più alto = più carico, ma l'orizzonte ingiallisce. */
    azzurro: 1.35,
    /** Forza della luce diretta del sole e di quella diffusa del cielo. */
    forzaSole: 118,
    forzaCielo: 1.8,
    /** Quanto è chiaro il cielo di notte, e la fascia arancione dopo il tramonto. */
    notte: 1.25,
    crepuscolo: 1.5,
    /** Di notte la luce diffusa conta tante volte di più: è l'occhio che si abitua al buio. */
    occhioNotte: 4.5,
    /** Luce diffusa che non manca mai quando il sole è basso o appena tramontato. */
    luceMinima: 3.6,
    /** Sotto le nuvole della pioggia l'occhio si abitua: la luce diffusa conta di tanto in più, altrimenti i monti diventano neri contro un cielo chiaro. */
    occhioPioggia: 1.2,
    /** Lo stesso all'alba e al tramonto, per sole e cielo; a mezzogiorno invece si stringe, altrimenti tutto è slavato. */
    occhioSera: 1.9,
    occhioMezzogiorno: 0.72,
    /** Luna: quante ore prima del tramonto sorge, inclinazione, forza della sua luce e luminosità del disco. */
    luna: { anticipo: 2.2, declinazione: 9, forza: 9, disco: 14 },
    /** Luce sulle nuvole, diretta e diffusa. Il tempo che fa è in `src/world/meteo.ts`. */
    nubi: { sole: 0.034, cielo: 0.62 },
    /** Ogni quanti secondi, al massimo, si rifanno i riflessi mentre la luce cambia. */
    ogniRiflessi: 0.6,
    /** Secondi in cui il tempo cambia da un meteo all'altro: in volo, e mentre si sceglie nel pannello "Ora e meteo". */
    cambiaMeteo: 25,
    cambiaMeteoScegliendo: 4,
    /** La tempesta di sabbia sta nel deserto: metri dal suo centro fino a cui è piena, e a cui finisce. */
    tempesta: [1700, 2900],
    /** Ore di gioco al minuto quando il tempo scorre: lento e veloce. */
    scorre: { fermo: 0, lento: 0.1, veloce: 1 },
  },

  sporco: {
    /** Secondi in una nuvola fitta (si vede a 20 metri) per impolverarsi del tutto, e quanto ci si può sporcare. */
    impolvera: 45,
    massimo: 0.62,
    /** Secondi di pioggia per bagnarsi e per lavare via la polvere, e secondi per asciugarsi. */
    bagna: 12,
    lava: 25,
    asciuga: 50,
  },

  pioggia: {
    /** Gocce che cadono e schizzi a terra disegnati attorno alla telecamera con la pioggia piena. */
    gocce: 3600,
    schizzi: 900,
    /** Metri al secondo a cui cadono, e secondi di scia che si vede di ognuna. */
    cade: 8.5,
    scia: 0.035,
    /** Quanto si vedono: 1 = bianche. */
    forza: 0.8,
    /** Quanto si scuriscono e si lisciano terra, strade e muri bagnati. */
    scurisce: 0.42,
    liscia: 0.62,
  },

  ombre: {
    /** Lato delle tre immagini delle ombre, in puntini: elicottero con corda e carico, mondo vicino, mondo lontano. */
    elicottero: 2048,
    vicina: 2048,
    larga: 2048,
    /** Lato dell'area coperta dalle due mappe del mondo, in metri. */
    areaVicina: 120,
    areaLarga: 820,
    /** Ogni quanti secondi si rifà comunque la mappa lontana, anche stando fermi. */
    ogniLarga: 12,
    /** Morbidezza del bordo delle ombre del mondo, in puntini. */
    bordo: 1.5,
    /** Quanto si allarga il bordo, in metri, per ogni metro tra l'elicottero e la sua ombra: il sole è largo mezzo grado. */
    sfuma: 0.0093,
    /** Quanta luce tolgono le pale in rotazione rispetto a quella vera, e quanto si intuisce ogni pala. */
    disco: 2.4,
    sfarfallio: 1,
  },

  piazzale: {
    /** Lunghezza (est-ovest) e larghezza (nord-sud) del cemento, e quanto sporge dal prato, in metri. */
    lunghezza: 150,
    larghezza: 90,
    sporge: 0.06,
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
    /** Quanto la telecamera sta in alto rispetto all'elicottero, in metri ogni metro di distanza circa: nel menu, e in Volo libero dove deve vedersi il cielo. */
    alta: 0.17,
    bassa: 0.03,
    /** Giri lenti della telecamera, finché non si tocca lo schermo: gradi al secondo. */
    rotazione: 2.2,
    /** Durata dello spostamento da un elicottero all'altro, in secondi. */
    passaggio: 1.4,
    distanzaMinima: 1.2,
    distanzaMassima: 140,
    /** Quanto la telecamera si allontana a metà strada quando gira attorno a un elicottero (0 = niente). */
    allarga: 0.6,
    /** Lo stesso in metri: da molto vicino serve comunque lo spazio per girare attorno al muso. */
    allargaMetri: 3,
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
  },
} as const;
