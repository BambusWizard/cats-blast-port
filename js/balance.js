// Port of CatsBalance. Every scoring and pacing number of a run.

import { clamp, clamp01, lerp, inverseLerp, smoothstep } from './math.js';
import { SIZE } from './bits.js';

export const PointsPerCell = 1;
export const PointsPerLine = 10;
export const AllClearBonus = 300;
export const ComboWindow = 3;
export const MaxComboMultiplier = 8;

export const WeightOrders = 0.3;
export const WeightForgiveness = 0.35;
export const WeightDependency = 0.2;
export const WeightSize = 0.15;

export const BeginnerRuns = 10;
export const PerfLow = 1000;
export const PerfHigh = 200000;
export const SkillStart = 0.25;
export const SkillGainUp = 0.2;
export const SkillGainDown = 0.1;
export const SkillMaxStep = 0.06;
export const SkillSlumpFloor = 0.12;
export const SkillPeakDecay = 0.003;
export const LiveMargin = 0.15;
export const LiveIntroFrom = 0.35;
export const LiveIntroTo = 0.7;

export const BeginnerEnd = 0.5;
export const BeginnerScale = 4000;
export const GiftScale = 12000;
export const WaveAmplitude = 0.22;
export const TensionPerDifficulty = 0.22;
export const TensionPerFullness = 0.25;
export const TensionAfterRelief = 0.1;
export const ReliefSets = 2;
export const ReliefTarget = 0.06;
export const MercyHealth = 0.3;
export const MaxRise = 0.15;
export const MaxFall = 0.35;
export const OpeningSets = 3;
export const CandidatesEasy = 30;
export const CandidatesHard = 100;

export const SimpleScale = 25000;
export const SpotsCap = 4;
export const SpotsBonus = 0.8;
export const SetupsCap = 3;
export const SetupsBonus = 0.4;
export const RoomBonus = 0.3;

export function linePoints(lines) {
  return (PointsPerLine * SIZE * lines * (lines + 1)) / 2;
}

export function scoreMove(cells, lines, allClear, comboState) {
  let points = cells * PointsPerCell;
  if (lines > 0) {
    comboState.combo = comboState.combo > 0 && comboState.movesSinceClear < ComboWindow ? comboState.combo + 1 : 1;
    comboState.movesSinceClear = 0;
    points += linePoints(lines) * Math.min(comboState.combo, MaxComboMultiplier);
    if (allClear) points += AllClearBonus;
  } else {
    comboState.movesSinceClear++;
    if (comboState.movesSinceClear >= ComboWindow) comboState.combo = 0;
  }
  return points;
}

export function setDifficulty(s) {
  if (!s.solvable) return 1;
  const orders = 1 - (s.orders - 1) / 5;
  const forgiveness = 1 - s.forgiveness;
  const dependency = Math.min(2, s.dependency) / 2;
  const size = clamp01((s.cells - 3) / 18);
  return WeightOrders * orders + WeightForgiveness * forgiveness + WeightDependency * dependency + WeightSize * size;
}

export function baseTarget(score, p) {
  const beginner = lerp(0.02, BeginnerEnd, 1 - Math.exp(-score / BeginnerScale));
  const start = lerp(0.03, 0.22, p.skill);
  const end = lerp(0.36, 0.8, p.skill);
  const scale = lerp(10000, 3000, p.skill);
  const rated = lerp(start, end, 1 - Math.exp(-score / scale));
  return lerp(beginner, rated, p.intro);
}

export function twoStepChance(p) {
  return smoothstep(0, 1, inverseLerp(0.3, 1, p.intro)) * lerp(0.35, 0.9, p.skill);
}

export function twoStepMax(p) {
  return p.skill >= 0.55 ? 2 : 1;
}

export function generosity(score, p) {
  return lerp(1, 0, p.intro) * Math.exp(-score / GiftScale);
}

export function clearingBonus(score, p) {
  return 0.05 + 0.55 * generosity(score, p);
}

export function giftDraw(score, p) {
  return 0.1 + 0.65 * generosity(score, p);
}

export function wave(p) {
  return lerp(0.08, WaveAmplitude, p.intro);
}

export function mercy(p) {
  return lerp(0.42, MercyHealth, p.intro);
}

export function forgivenessFloor(score, p) {
  const early = lerp(0.65, 0.3, 1 - Math.exp(-score / GiftScale));
  const rated = lerp(0.45, 0.18, 1 - Math.exp(-score / lerp(7000, 3000, p.skill)));
  return lerp(early, rated, p.intro);
}

export function candidates(target) {
  return Math.round(lerp(CandidatesEasy, CandidatesHard, target));
}

export function tierWeight(tier, target, p) {
  if (tier === 0) return lerp(1.4, 0.55, target);
  if (tier === 1) return 1;
  return lerp(0.2, 2, target) * lerp(0.25, 1, p.intro);
}

export function simplicity(score, p) {
  return lerp(1, 0, p.intro) * Math.exp(-score / SimpleScale);
}

const BEGINNER = {
  O4: 3,
  R6: 2.5,
  I3: 1.6,
  I4: 1.4,
  I2: 1,
  O9: 0.6,
  I5: 0.5,
  V3: 0.35,
  L4: 0.25,
  T4: 0.15,
  S4: 0.08,
  V5: 0.08,
};

export function beginnerShapeWeight(family) {
  return BEGINNER[family] ?? 0.02;
}

export function shapeWeight(shape, target, p, simple) {
  return shape.familyShare * lerp(tierWeight(shape.tier, target, p), beginnerShapeWeight(shape.family), simple);
}

export { clamp, clamp01 };
