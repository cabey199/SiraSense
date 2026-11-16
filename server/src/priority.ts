import type { Severity } from '../../shared/types.js';

export const severityValues: Record<Severity, number> = {
  LOW: 25,
  MEDIUM: 50,
  HIGH: 75,
  CRITICAL: 100,
};

export function normalizeConfirmations(confirmations: number, referenceMax = 50): number {
  const bounded = Math.min(Math.max(confirmations, 0), referenceMax);
  return 50 + (50 * Math.log1p(bounded)) / Math.log1p(referenceMax);
}

export function calculatePriority(input: { severity: Severity | number; urgency: number; confirmations: number; proximityScore: number }): number {
  const severityScore = typeof input.severity === 'number' ? input.severity : severityValues[input.severity];
  const score = severityScore * 0.35 + input.urgency * 0.20 + normalizeConfirmations(input.confirmations) * 0.25 + input.proximityScore * 0.20;
  return Number(Math.min(100, Math.max(0, score)).toFixed(2));
}
