// Web Audio voices for the JuiceKit set. Music is Snowy Village (Louswan, CC-BY 3.0).

const SETS = {
  click: { files: ['click.mp3'], volume: 0.6, pitch: [0.95, 1.05] },
  open: { files: ['open.wav'], volume: 0.7, pitch: [1, 1] },
  close: { files: ['close.wav'], volume: 0.7, pitch: [1, 1] },
  fanfare: { files: ['fanfare.wav'], volume: 0.8, pitch: [1, 1] },
  tick: { files: ['tick.wav'], volume: 0.6, pitch: [1, 1] },
  pick: { files: ['pop1.wav', 'pop2.wav'], volume: 0.7, pitch: [0.95, 1.05] },
  place: { files: ['place1.wav', 'place2.wav', 'place3.wav'], volume: 0.9, pitch: [0.95, 1.05] },
  clear: { files: ['break1.wav', 'break2.wav', 'break3.wav', 'break4.wav', 'break5.wav'], volume: 0.8, pitch: [0.97, 1.03] },
  praise: { files: ['claim1.wav', 'claim2.wav'], volume: 0.8, pitch: [1, 1] },
  invalid: { files: ['close.wav'], volume: 0.5, pitch: [1, 1] },
  gameOver: { files: ['hurt.wav'], volume: 0.8, pitch: [1, 1] },
  sleep: { files: ['tick.wav'], volume: 0.5, pitch: [1, 1] },
};

function fetchBytes(url) {
  return fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
}

function decodeWithin(ctx, data, ms) {
  if (!data) return Promise.resolve(null);
  return Promise.race([
    ctx.decodeAudioData(data.slice(0)).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

// Returns immediately. Phones keep AudioContext suspended until a tap, and
// decodeAudioData on that state can fail to ever finish, which used to pin the loading screen.
export function createAudio(save) {
  const ctx = new AudioContext();
  const buffers = {};
  let clips = null;
  let musicBytes = null;

  function warm() {
    if (clips) return;
    clips = Promise.all(
      Object.entries(SETS).map(async ([name, set]) => {
        const bytes = [];
        for (const file of set.files) bytes.push(await fetchBytes(`assets/sfx/${file}`));
        return [name, bytes];
      }),
    );
    musicBytes = fetchBytes('assets/music/snowy.ogg');
  }

  let musicGain = null;
  let musicBuf = null;
  let musicOn = false;
  let decodeJob = null;

  function startMusic() {
    if (!musicBuf || musicOn || !save.music) return;
    if (!musicGain) {
      musicGain = ctx.createGain();
      musicGain.connect(ctx.destination);
    }
    musicGain.gain.value = 0.45;
    const src = ctx.createBufferSource();
    src.buffer = musicBuf;
    src.loop = true;
    src.connect(musicGain);
    src.start();
    musicOn = true;
  }

  function beginDecode() {
    warm();
    if (decodeJob || ctx.state !== 'running') return;
    decodeJob = (async () => {
      const loaded = await clips;
      await Promise.all(
        loaded.map(async ([name, list]) => {
          const decoded = [];
          for (const data of list) {
            const buf = await decodeWithin(ctx, data, 4000);
            if (buf) decoded.push(buf);
          }
          buffers[name] = decoded;
        }),
      );
      if (!musicBuf) musicBuf = await decodeWithin(ctx, await musicBytes, 8000);
      startMusic();
    })().catch(() => {
      decodeJob = null;
    });
  }

  function play(name, pitch = 1, volume = 1) {
    if (!save.sound || ctx.state !== 'running') return;
    const ready = buffers[name];
    const set = SETS[name];
    if (!ready?.length || !set) return;
    const clip = ready[(Math.random() * ready.length) | 0];
    const span = set.pitch[1] - set.pitch[0];
    const rate = pitch * (set.pitch[0] + Math.random() * span);
    try {
      const src = ctx.createBufferSource();
      src.buffer = clip;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = set.volume * volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      /* a clip that is still detaching */
    }
  }

  return {
    play,
    warm,
    unlock() {
      ctx.resume().then(() => beginDecode());
    },
    setMusic(on) {
      save.music = on;
      if (!musicGain) {
        if (on) ctx.resume().then(() => beginDecode());
        return;
      }
      musicGain.gain.value = on ? 0.45 : 0;
      if (on) startMusic();
    },
  };
}
