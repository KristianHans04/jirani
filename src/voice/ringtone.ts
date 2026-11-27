const notes = [
  [523.25, 0],
  [659.25, 0.24],
  [523.25, 0.68],
  [659.25, 0.92],
] as const;
let context: AudioContext | undefined;

function audioContext() {
  if (typeof AudioContext === "undefined") return;
  try {
    context ??= new AudioContext();
    return context;
  } catch {
    return;
  }
}

export function prepareCallAudio() {
  const audio = audioContext();
  if (audio?.state === "suspended") void audio.resume().catch(() => undefined);
}

export function startRingtone() {
  const audio = audioContext();
  if (!audio) return () => undefined;

  const tones = new Set<OscillatorNode>();
  const chime = () => {
    if (audio.state !== "running") return;
    for (const [frequency, delay] of notes) {
      const at = audio.currentTime + delay;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.04, at + 0.04);
      volume.gain.linearRampToValueAtTime(0, at + 0.21);
      tone.type = "sine";
      tone.frequency.value = frequency;
      tone.connect(volume);
      volume.connect(audio.destination);
      tones.add(tone);
      tone.onended = () => {
        tones.delete(tone);
        tone.disconnect();
        volume.disconnect();
      };
      tone.start(at);
      tone.stop(at + 0.22);
    }
  };

  chime();
  const interval = setInterval(chime, 2_500);
  return () => {
    clearInterval(interval);
    for (const tone of tones) tone.stop();
  };
}
