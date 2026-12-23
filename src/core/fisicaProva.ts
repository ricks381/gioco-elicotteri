import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config';

/** Controlla che il motore fisico funzioni su questo dispositivo e quanto costa un secondo di simulazione. */
export async function provaRapier(): Promise<{ versione: string; ms: number; riposo: number }> {
  await RAPIER.init();
  const mondo = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  mondo.timestep = 1 / CONFIG.fisica.passiAlSecondo;
  mondo.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
  const casse = Array.from({ length: 60 }, (_, i) => {
    const corpo = mondo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation((i % 6) * 1.5, 0.6 + Math.floor(i / 6) * 1.1, 0));
    mondo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setDensity(500), corpo);
    return corpo;
  });
  const t = performance.now();
  for (let i = 0; i < CONFIG.fisica.passiAlSecondo; i++) mondo.step();
  const ms = performance.now() - t;
  const riposo = casse[0]!.translation().y;
  mondo.free();
  return { versione: RAPIER.version(), ms, riposo };
}
