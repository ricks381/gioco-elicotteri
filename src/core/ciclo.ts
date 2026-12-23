/** Fa avanzare la simulazione a passi sempre uguali, qualunque sia la velocità di disegno. */
export class CicloFisso {
  /** Passi eseguiti dall'inizio. */
  passi = 0;
  /** Quanto manca al prossimo passo, da 0 a 1: serve a interpolare tra lo stato precedente e quello attuale. */
  alfa = 0;
  private resto = 0;

  constructor(
    readonly dt: number,
    private readonly maxPassi: number,
    private readonly passo: (dt: number) => void,
  ) {}

  /** Consuma il tempo trascorso e restituisce quanti passi ha eseguito. */
  avanza(secondi: number): number {
    // il margine minuscolo evita di perdere un passo per l'arrotondamento dei decimali
    this.resto += secondi;
    let n = Math.floor(this.resto / this.dt + 1e-9);
    if (n > this.maxPassi) {
      n = this.maxPassi;
      this.resto = n * this.dt;
    }
    this.esegui(n);
    this.resto = Math.max(0, this.resto - n * this.dt);
    this.alfa = Math.min(this.resto / this.dt, 1 - 1e-9);
    return n;
  }

  /** Esegue esattamente n passi, senza guardare l'orologio (usato dai test). */
  esegui(n: number): void {
    for (let i = 0; i < n; i++) this.passo(this.dt);
    this.passi += n;
  }
}
