(() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let context;
  let desired = { index: -1 };
  let revision = 0;
  let activeIndex = -1;
  let loadingIndex = -1;
  let stems = [];
  const buffers = new Map();
  let voices = 0;

  function buffer(file) {
    if (!buffers.has(file)) {
      if (!file.endsWith(".wav")) {
        const music = [...buffers.keys()].filter(key => !key.endsWith(".wav"));
        if (music.length >= 4) buffers.delete(music[0]);
      }
      const pending = fetch(new URL("assets/assets/audio/" + file, document.baseURI))
        .then(response => {
          if (!response.ok) throw new Error("Audio " + response.status);
          return response.arrayBuffer();
        })
        .then(bytes => context.decodeAudioData(bytes))
        .catch(error => {
          buffers.delete(file);
          throw error;
        });
      buffers.set(file, pending);
    }
    return buffers.get(file);
  }

  function play(audio, amount, loop) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = audio;
    source.loop = loop;
    gain.gain.value = loop ? 0 : amount;
    source.connect(gain).connect(context.destination);
    source.start();
    if (loop) volume(gain, amount);
    source.addEventListener("ended", () => {
      source.disconnect();
      gain.disconnect();
    }, { once: true });
    return { source, gain };
  }

  function volume(gain, amount) {
    gain.gain.setTargetAtTime(amount, context.currentTime, .055);
  }

  function stop() {
    revision++;
    activeIndex = loadingIndex = -1;
    for (const { source, gain } of stems) {
      volume(gain, 0);
      source.stop(context.currentTime + .18);
    }
    stems = [];
  }

  function sync() {
    if (!context || context.state !== "running" || document.hidden) return;
    const { index, name, music, ambient } = desired;
    if (index < 0 || !(music || ambient)) {
      stop();
      return;
    }
    if (activeIndex === index) {
      for (const stem of stems) volume(stem.gain, desired[stem.channel]);
      return;
    }
    if (loadingIndex === index) return;
    stop();
    const id = revision;
    loadingIndex = index;
    const files = { music: name + ".mp3", ambient: "air" + index + ".m4a" };
    Promise.allSettled(Object.entries(files).map(async ([channel, file]) => {
      const audio = await buffer(file);
      if (id !== revision || context.state !== "running" || document.hidden) return;
      stems.push({ ...play(audio, desired[channel], true), channel });
    })).then(() => {
      if (id !== revision) return;
      loadingIndex = -1;
      if (stems.length) activeIndex = index;
    });
  }

  function unlock() {
    if (!Audio || document.hidden) return;
    context ||= new Audio();
    context.onstatechange = sync;
    if (context.state === "running") sync();
    else context.resume().then(sync).catch(() => {});
  }

  for (const event of ["pointerup", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && context) stop();
    else sync();
  });

  window.nexusAudio = {
    scene(name, index, music, ambient) {
      const changed = desired.index !== index;
      desired = { name, index, music, ambient };
      if (changed && context) stop();
      sync();
    },
    cue(key, gain, limit) {
      if (!context || context.state !== "running" || voices >= limit || document.hidden) return;
      voices++;
      const started = performance.now();
      buffer(key + ".wav").then(audio => {
        if (context.state !== "running" || document.hidden || performance.now() - started > 450) {
          voices--;
          return;
        }
        const { source } = play(audio, gain, false);
        source.addEventListener("ended", () => voices--, { once: true });
      }).catch(() => voices--);
    }
  };
})();

