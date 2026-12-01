// Port of PlayerSkill. The hidden rating behaves like a capped ELO.

import { clamp, clamp01, lerp, inverseLerp, smoothstep } from './math.js';
import {
  BeginnerRuns,
  PerfLow,
  PerfHigh,
  SkillStart,
  SkillGainUp,
  SkillGainDown,
  SkillMaxStep,
  SkillSlumpFloor,
  SkillPeakDecay,
  LiveMargin,
  LiveIntroFrom,
  LiveIntroTo,
} from './balance.js';

export function introOf(finishedRuns) {
  return smoothstep(0, 1, clamp01(finishedRuns / BeginnerRuns));
}

export function ratingOf(save) {
  return save.skillRated ? save.skill : SkillStart;
}

export function profileOf(save) {
  return { intro: introOf(save.gamesPlayed), skill: ratingOf(save) };
}

export function performance(score) {
  return clamp01(Math.log(Math.max(1, score) / PerfLow) / Math.log(PerfHigh / PerfLow));
}

export function liveProfile(p, score) {
  const perf = performance(score);
  return {
    intro: Math.max(p.intro, inverseLerp(LiveIntroFrom, LiveIntroTo, perf)),
    skill: Math.max(p.skill, perf - LiveMargin),
  };
}

export function reportSkill(save, score) {
  let rating = ratingOf(save);
  let peak = save.skillRated ? Math.max(save.skillPeak, rating) : rating;
  const intro = introOf(save.gamesPlayed);
  const delta = performance(score) - rating;
  const gain = (delta >= 0 ? SkillGainUp : SkillGainDown) * lerp(0.25, 1, intro);
  const step = clamp(gain * delta, -SkillMaxStep, SkillMaxStep);
  rating = clamp01(Math.max(rating + step, peak - SkillSlumpFloor));
  peak = Math.max(rating, peak - SkillPeakDecay);
  save.skill = rating;
  save.skillPeak = peak;
  save.skillRated = true;
  return rating;
}
