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

export async function createAudio(save) {
  const ctx = new AudioContext();
  const buffers = {};
  await Promise.all(
    Object.entries(SETS).map(async ([name, set]) => {
      buffers[name] = [];
      for (const file of set.files) {
        try {
          const res = await fetch(`assets/sfx/${file}`);
          const data = await res.arrayBuffer();
          buffers[name].push(await ctx.decodeAudioData(data.slice(0)));
        } catch {
          /* skip a clip the browser cannot decode */
        }
      }
    }),
  );

  let music = null;
  let musicGain = null;
  try {
    const res = await fetch('assets/music/snowy.ogg');
    const data = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(data.slice(0));
    musicGain = ctx.createGain();
    musicGain.gain.value = save.music ? 0.45 : 0;
    musicGain.connect(ctx.destination);
    const start = () => {
      if (!music) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(musicGain);
      src.start();
      music.current = src;
    };
    music = { buf, current: null, start };
  } catch {
    music = null;
  }

  let started = false;

  function play(name, pitch = 1, volume = 1) {
    if (!save.sound) return;
    const clips = buffers[name];
    const set = SETS[name];
    if (!clips?.length || !set) return;
    const clip = clips[(Math.random() * clips.length) | 0];
    const span = set.pitch[1] - set.pitch[0];
    const rate = pitch * (set.pitch[0] + Math.random() * span);
    const src = ctx.createBufferSource();
    src.buffer = clip;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = set.volume * volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  return {
    play,
    unlock() {
      ctx.resume();
      if (!started && music && save.music) {
        started = true;
        music.start();
      }
    },
    setMusic(on) {
      save.music = on;
      if (!musicGain) return;
      musicGain.gain.value = on ? 0.45 : 0;
      if (on && !started) {
        started = true;
        ctx.resume();
        music.start();
      }
    },
  };
}
