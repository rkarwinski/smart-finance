export const normalize = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

export const letterCount = (s) => (s.match(/\p{L}/gu) || []).length;

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const same = (a, b) => Math.abs(a - b) < 0.005;
export const sum = (xs) => round2(xs.reduce((a, b) => a + b, 0));
