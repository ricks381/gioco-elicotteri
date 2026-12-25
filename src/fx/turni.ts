/**
 * I lavori pesanti che non servono a ogni fotogramma: vista dal gancio, ombre del mondo vicino, ombre lontane, riflessi del cielo.
 * Se ne capitano due insieme quel fotogramma arriva in ritardo e si sente uno scatto, anche se la media è alta: qui se ne fa sempre uno solo.
 * I fotogrammi pari sono delle ombre vicine, i dispari della vista dal gancio; i lavori rari prendono il posto di uno di loro.
 */
export class Turni {
  private numero = 0;
  private preso = false;
  private gancio = false;

  /** All'inizio di ogni fotogramma. `gancio` = c'è la vista dal gancio, che si prende i dispari. */
  comincia(gancio: boolean): void {
    this.numero++;
    this.preso = false;
    this.gancio = gancio;
  }

  private get pari(): boolean {
    return this.numero % 2 === 0;
  }

  /** Un lavoro raro (riflessi, ombre lontane) vorrebbe farsi adesso: può? Se sì, questo fotogramma è suo. */
  raro(): boolean {
    if (this.preso || (this.gancio && !this.pari)) return false;
    this.preso = true;
    return true;
  }

  /** Tocca alle ombre vicine? Se un lavoro raro si è preso il fotogramma, aspettano il prossimo turno. */
  get vicine(): boolean {
    return this.pari && !this.preso;
  }

  /** Tocca alla vista dal gancio? */
  get vistaGancio(): boolean {
    return !this.pari;
  }
}
