// 소리는 모두 WebAudio 로 만든다. 모음마다 울림 높이(포먼트) 두 개를 골라 톱니파를 거르면
// 사람 목소리 비슷한 모음이 난다. 값은 대략의 위치만 맞춘 근삿값이고 재서 얻은 것이 아니다.
import { decompose } from './hangul.js';

const FORMANTS = {
  ㅏ: [800, 1250], ㅓ: [600, 1000], ㅗ: [420, 760], ㅜ: [330, 800], ㅡ: [380, 1400], ㅣ: [290, 2250], ㅐ: [570, 1950],
};
// 이중 모음은 두 울림 사이를 미끄러진다
const GLIDES = {
  ㅑ: 'ㅣㅏ', ㅕ: 'ㅣㅓ', ㅛ: 'ㅣㅗ', ㅠ: 'ㅣㅜ', ㅒ: 'ㅣㅐ', ㅖ: 'ㅣㅐ', ㅘ: 'ㅗㅏ', ㅝ: 'ㅜㅓ', ㅙ: 'ㅗㅐ', ㅞ: 'ㅜㅐ', ㅚ: 'ㅗㅐ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ', ㅔ: 'ㅐㅐ',
};
const SCALE = [196, 220, 261.6, 293.7, 329.6, 392, 440]; // 다섯 음 음계

export function createAudio(isOn) {
  let ctx = null;
  const ready = () => {
    if (!isOn()) return null;
    const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Ctx) return null;
    ctx ??= new Ctx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // 새로 고치거나 떠나면 거부된다
    return ctx;
  };

  function noise(at, freq, dur, vol) {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buf;
    band.type = 'bandpass';
    band.frequency.value = freq;
    gain.gain.value = vol;
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start(at);
  }

  function say(syllable, degree = 2, delay = 0, dur = 0.2) {
    if (!ready()) return;
    const { c, v, f } = decompose(syllable);
    const at = ctx.currentTime + delay;
    if (c !== 'ㅇ') noise(at, 'ㅅㅆㅈㅉㅊㅎ'.includes(c) ? 4200 : 'ㅁㄴㄹ'.includes(c) ? 500 : 1600, 0.05, 0.12);
    const [from, to] = GLIDES[v] ? [...GLIDES[v]].map((x) => FORMANTS[x]) : [FORMANTS[v], FORMANTS[v]];
    const voice = ctx.createOscillator();
    const pitch = SCALE[Math.min(degree, SCALE.length - 1)];
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(pitch * 1.03, at);
    voice.frequency.exponentialRampToValueAtTime(pitch, at + 0.08);
    const out = ctx.createGain();
    const len = f ? dur * 0.8 : dur;
    out.gain.setValueAtTime(0.0001, at);
    out.gain.exponentialRampToValueAtTime(0.16, at + 0.025);
    out.gain.exponentialRampToValueAtTime(0.0001, at + len);
    out.connect(ctx.destination);
    for (const k of [0, 1]) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = k ? 9 : 6;
      band.frequency.setValueAtTime(from[k], at);
      band.frequency.linearRampToValueAtTime(to[k], at + 0.09);
      voice.connect(band).connect(out);
    }
    voice.start(at);
    voice.stop(at + len + 0.02);
  }

  return {
    say,
    bump() { if (ready()) noise(ctx.currentTime, 180, 0.09, 0.5); },
    stamp() { if (ready()) { noise(ctx.currentTime, 120, 0.16, 0.9); noise(ctx.currentTime, 900, 0.05, 0.2); } },
    sing(word) { [...word].forEach((s, k) => say(s, 2 + k * 2, 0.18 + k * 0.26, 0.34)); },
  };
}
