// Port of PieceDirector. Every dealt set can be fully placed, unless even three dots cannot.

import { ALL, getShape } from './shapes.js';
import { health, setups, placeAndClear } from './bits.js';
import { solvable, analyze, shapeFits } from './solver.js';
import { liveProfile } from './skill.js';
import { defaultRng } from './math.js';
import {
  OpeningSets,
  ReliefSets,
  ReliefTarget,
  MaxRise,
  MaxFall,
  TensionPerDifficulty,
  TensionPerFullness,
  TensionAfterRelief,
  SkillStart,
  baseTarget,
  wave,
  mercy,
  forgivenessFloor,
  twoStepChance,
  twoStepMax,
  clearingBonus,
  giftDraw,
  candidates,
  simplicity,
  shapeWeight,
  SpotsCap,
  SpotsBonus,
  SetupsCap,
  SetupsBonus,
  RoomBonus,
  clamp,
  clamp01,
} from './balance.js';

export function createDirectorState(intro, skill) {
  return {
    sets: 0,
    tension: 0,
    target: 0,
    reliefLeft: 0,
    recent: [],
    intro,
    skill: skill ?? SkillStart,
  };
}

export class PieceDirector {
  constructor(rng = defaultRng()) {
    this.rng = rng;
    this.candidate = [null, null, null];
    this.clearers = [];
    this.weights = null;
    this.weightTotal = 0;
    this.clearerTotal = 0;
    this.simplicity = 0;
    this.state = createDirectorState(1, SkillStart);
    this.lastStats = null;
    this.lastMode = 'build';
  }

  load(state) {
    this.state = state ?? createDirectorState(1, SkillStart);
    if (!this.state.recent) this.state.recent = [];
  }

  next(lo, hi, score) {
    const s = this.state;
    s.sets++;
    const boardHealth = health(lo, hi);
    const profile = liveProfile({ intro: s.intro, skill: s.skill }, score);

    let mode;
    if (s.sets <= OpeningSets) mode = 'opening';
    else if (s.reliefLeft > 0) mode = 'relief';
    else if (s.tension >= 1 || boardHealth < mercy(profile)) {
      s.reliefLeft = ReliefSets;
      mode = 'relief';
    } else mode = 'build';

    const desired =
      mode === 'opening'
        ? baseTarget(0, profile)
        : mode === 'relief'
          ? ReliefTarget
          : baseTarget(score, profile) + wave(profile) * clamp01(s.tension);
    const step = clamp(desired - s.target, -MaxFall, MaxRise);
    s.target = clamp01(s.target + step);

    const floor = mode === 'build' ? forgivenessFloor(score, profile) : 0.6;
    const learner = { intro: s.intro, skill: profile.skill };
    const twoStep = mode === 'build' && this.rng.nextDouble() < twoStepChance(learner) ? twoStepMax(profile) : 0;
    const bonus = clearingBonus(score, profile);
    const gift = mode === 'opening' ? 0 : giftDraw(score, profile);
    this.simplicity = simplicity(score, learner);
    this.weigh(s.target, profile);
    this.findClearers(lo, hi);

    let best = null;
    let bestStats = null;
    let bestValue = -Infinity;
    const tries = candidates(s.target);
    for (let attempt = 0; attempt < tries; attempt++) {
      this.draw(gift);
      if (!solvable(lo, hi, this.candidate[0], this.candidate[1], this.candidate[2])) continue;
      const stats = analyze(lo, hi, this.candidate[0], this.candidate[1], this.candidate[2]);
      const value = this.value(mode, stats, s.target, floor, twoStep, bonus);
      if (value <= bestValue) continue;
      bestValue = value;
      best = this.candidate.slice();
      bestStats = stats;
    }

    if (!best) {
      best = this.fallback(lo, hi);
      bestStats = this.lastFallbackStats;
      mode = 'fallback';
    }

    this.lastStats = bestStats;
    this.lastMode = mode;
    if (mode === 'relief' || mode === 'fallback') {
      if (s.reliefLeft > 0) s.reliefLeft--;
      if (s.reliefLeft === 0) s.tension = TensionAfterRelief;
    } else if (mode === 'build') {
      s.tension += TensionPerDifficulty * bestStats.difficulty + TensionPerFullness * (1 - boardHealth);
    }
    for (const shape of best) {
      s.recent.push(shape.family);
      if (s.recent.length > 6) s.recent.shift();
    }
    return best;
  }

  value(mode, stats, target, floor, twoStep, bonus) {
    let value = stats.clearingPieces * bonus;
    if (this.simplicity > 0.01) {
      value +=
        this.simplicity *
        ((SpotsBonus * Math.min(stats.spots, SpotsCap)) / SpotsCap +
          (SetupsBonus * Math.min(setups(stats.boardLo, stats.boardHi), SetupsCap)) / SetupsCap +
          RoomBonus * stats.healthAfter);
    }
    if (stats.dependency > twoStep) value -= 2;
    for (const shape of this.candidate) if (this.state.recent.includes(shape.family)) value -= 0.04;
    value += this.rng.nextDouble() * 0.03;

    if (mode === 'opening') {
      if (stats.orders < 6) value -= 10;
      return value - Math.abs(stats.difficulty - target);
    }
    if (mode === 'relief') {
      if (stats.forgiveness < floor) value -= 2;
      return (
        value +
        stats.maxLines * 0.25 +
        stats.healthAfter * 0.5 +
        stats.forgiveness * 0.3 -
        Math.max(0, stats.difficulty - target - 0.15) * 2
      );
    }
    if (stats.forgiveness < floor) value -= 2;
    return value - Math.abs(stats.difficulty - target);
  }

  findClearers(lo, hi) {
    this.clearers.length = 0;
    this.clearerTotal = 0;
    for (const shape of ALL) {
      for (let i = 0; i < shape.masksLo.length; i++) {
        if ((lo & shape.masksLo[i]) !== 0 || (hi & shape.masksHi[i]) !== 0) continue;
        if (placeAndClear(lo, hi, shape.masksLo[i], shape.masksHi[i]).lines === 0) continue;
        this.clearers.push(shape);
        this.clearerTotal += this.weights[shape.index];
        break;
      }
    }
  }

  weigh(target, profile) {
    if (!this.weights) this.weights = new Array(ALL.length);
    this.weightTotal = 0;
    for (let i = 0; i < ALL.length; i++) {
      this.weights[i] = shapeWeight(ALL[i], target, profile, this.simplicity);
      this.weightTotal += this.weights[i];
    }
  }

  draw(gift) {
    for (let i = 0; i < 3; i++) {
      let pick;
      let guard = 0;
      do {
        pick =
          this.clearerTotal > 0 && this.rng.nextDouble() < gift
            ? this.pick(this.clearers, this.clearerTotal)
            : this.pick(ALL, this.weightTotal);
      } while (guard++ < 8 && ((i > 0 && this.candidate[0].family === pick.family) || (i > 1 && this.candidate[1].family === pick.family)));
      this.candidate[i] = pick;
    }
  }

  pick(from, total) {
    let roll = this.rng.nextDouble() * total;
    for (const shape of from) {
      roll -= this.weights[shape.index];
      if (roll <= 0) return shape;
    }
    return from[from.length - 1];
  }

  fallback(lo, hi) {
    const small = ALL.filter((s) => s.count <= 3 && shapeFits(lo, hi, s));
    let best = null;
    let bestValue = -Infinity;
    this.lastFallbackStats = null;
    for (let i = 0; i < small.length; i++) {
      for (let j = i; j < small.length; j++) {
        for (let k = j; k < small.length; k++) {
          if (!solvable(lo, hi, small[i], small[j], small[k])) continue;
          const st = analyze(lo, hi, small[i], small[j], small[k]);
          const value = st.maxLines + st.healthAfter + st.cells * 0.05 + this.rng.nextDouble() * 0.1;
          if (value <= bestValue) continue;
          bestValue = value;
          best = [small[i], small[j], small[k]];
          this.lastFallbackStats = st;
        }
      }
    }
    if (best) return this.shuffle(best);
    const dot = getShape('Dot_0');
    this.lastFallbackStats = analyze(lo, hi, dot, dot, dot);
    return [dot, dot, dot];
  }

  shuffle(set) {
    for (let i = set.length - 1; i > 0; i--) {
      const j = this.rng.next(i + 1);
      const tmp = set[i];
      set[i] = set[j];
      set[j] = tmp;
    }
    return set;
  }
}
