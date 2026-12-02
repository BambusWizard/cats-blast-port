// localStorage stand-in for CatsModule + the sound toggles.

const KEY = 'cats-blast-v1';

export function freshSave() {
  return {
    best: 0,
    gamesPlayed: 0,
    totalLines: 0,
    bestCombo: 0,
    skill: 0,
    skillPeak: 0,
    skillRated: false,
    firstPlayUtc: new Date().toISOString(),
    sound: true,
    music: true,
    vibration: true,
    nickname: '',
    run: null,
  };
}

function normalize(raw) {
  const save = freshSave();
  if (!raw || typeof raw !== 'object') return save;
  for (const key of Object.keys(save)) {
    if (raw[key] !== undefined && raw[key] !== null) save[key] = raw[key];
  }
  if (!save.firstPlayUtc) save.firstPlayUtc = new Date().toISOString();
  if (save.run && !save.run.director) save.run = null;
  return save;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshSave();
    return normalize(JSON.parse(raw));
  } catch {
    return freshSave();
  }
}

export function persist(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* private mode */
  }
}
