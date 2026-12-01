// UnityEngine.Mathf pieces the balance code depends on.
// Lerp is unclamped. InverseLerp and SmoothStep clamp, matching Unity.

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function clamp01(v) {
  return clamp(v, 0, 1);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function inverseLerp(a, b, v) {
  if (a === b) return 0;
  return clamp01((v - a) / (b - a));
}

export function smoothstep(edge0, edge1, x) {
  const t = inverseLerp(edge0, edge1, x);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

export function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

export function easeInBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return c3 * t * t * t - c1 * t * t;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return {
    nextDouble() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    next(n) {
      return Math.floor(this.nextDouble() * n);
    },
  };
}

export function defaultRng() {
  return {
    nextDouble: () => Math.random(),
    next: (n) => Math.floor(Math.random() * n),
  };
}
