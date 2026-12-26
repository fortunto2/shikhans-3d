type Pose = [number, number, number, number, number, boolean];

export function savePose(pose: Pose) {
  try { sessionStorage.setItem('stood', JSON.stringify(pose)); }
  catch { /* A private tab may deny storage. Navigation still works. */ }
}

export function takePose(): Pose | undefined {
  try {
    const raw = sessionStorage.getItem('stood');
    if (!raw) return;
    sessionStorage.removeItem('stood');
    const p: unknown = JSON.parse(raw);
    if (Array.isArray(p) && p.length === 6 && p.slice(0, 5).every(Number.isFinite) && typeof p[5] === 'boolean') return p as Pose;
  } catch { /* Optional across reloads. */ }
}
