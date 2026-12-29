import { THEMES, TRACKS } from '../Constants';

export type TrackId = keyof typeof TRACKS;
export type MusicMode = 'explore' | 'combat' | 'boss' | 'rage' | 'village' | 'story';

export const soundtrack = (region: number, mode: MusicMode): TrackId =>
  mode === 'village'
    ? 'fairy-adventure'
    : mode === 'story'
      ? 'choir-1'
      : THEMES[Math.max(0, Math.min(THEMES.length - 1, region))][mode];

type Loop = {
  id: TrackId;
  buffer: AudioBuffer;
  start: number;
  end: number;
};

type Voice = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  offset: number;
  began: number;
  volume: number;
};

const volumeFor = (mode: MusicMode) =>
  mode === 'village' ? 0.54 : mode === 'explore' ? 0.72 : mode === 'combat' ? 0.92 : 1.1;

// Режем лишь тишину с краёв, сохраняя паузы внутри фразы. В Boss Battle 10
// после последнего удара записано ещё 9,3 с тишины. Длительность MP3 с учётом
// задержки кодека зависит от декодера, поэтому границы измеряем в самом PCM.
export function prepareLoop(id: TrackId, buffer: AudioBuffer): Loop {
  const { sampleRate, length } = buffer;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const block = Math.round(sampleRate * 0.01);
  const audible = (from: number) => {
    let energy = 0;
    for (const channel of channels) {
      for (let i = from; i < from + block; i++) energy += channel[i] * channel[i];
    }
    // Порог −33 дБ по среднеквадратичному уровню за 10 мс.
    return energy > 0.0005 * block * channels.length;
  };
  let first = 0,
    end = length;
  while (first + block <= end && !audible(first)) first += block;
  while (end - block >= first && !audible(end - block)) end -= block;
  if (end - first < sampleRate) throw new Error('Нет музыкального фрагмента');

  // Подмешиваем начало в хвост один раз. После последнего сэмпла Web Audio
  // переходит к следующему сэмплу начала без JS-таймеров и поиска по MP3.
  // На ритмичных темах стык короткий, на затухающем хоре делаем наплыв.
  const seconds = id.startsWith('choir-') ? 1.15 : 0.004;
  const overlap = Math.min(Math.round(sampleRate * seconds), Math.floor((end - first) / 3));
  for (const channel of channels) {
    for (let i = 0; i < overlap; i++) {
      const ratio = i / (overlap - 1);
      const tail = end - overlap + i;
      channel[tail] = channel[tail] * Math.sqrt(1 - ratio) + channel[first + i] * Math.sqrt(ratio);
    }
  }
  return { id, buffer, start: (first + overlap) / sampleRate, end: end / sampleRate };
}

function fade(gain: GainNode, target: number, at: number, duration: number): void {
  const param = gain.gain;
  const from = param.value;
  param.cancelScheduledValues(at);
  param.setValueAtTime(from, at);
  for (let i = 1; i <= 8; i++) {
    const fraction = i / 8;
    const level = Math.sqrt((1 - fraction) * from * from + fraction * target * target);
    param.linearRampToValueAtTime(level, at + duration * fraction);
  }
}

export class RecordedMusic {
  failed = false;
  private active: Loop | null = null;
  private ready: Loop | null = null;
  private voice: Voice | null = null;
  private fading = new Set<Voice>();
  private pending: AbortController | null = null;
  private requested: TrackId | null = null;
  private retryAt = 0;
  private positions = new Map<TrackId, number>();
  private decoder?: OfflineAudioContext;

  constructor(
    private context: AudioContext,
    private bus: AudioNode,
  ) {}

  private async load(id: TrackId): Promise<void> {
    const request = new AbortController();
    this.pending = request;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = !request.signal.aborted;
      request.abort();
    }, 12000);
    try {
      const response = await fetch(TRACKS[id].url, { signal: request.signal });
      if (!response.ok) throw new Error('Музыка недоступна');
      const bytes = await response.arrayBuffer();
      if (request.signal.aborted) throw new Error('Загрузка отменена');
      // Все исходники стерео 32 кГц. Не разворачиваем их в более тяжёлые
      // буферы 48/96 кГц выходного устройства и не декодируем весь плейлист.
      this.decoder ??= new OfflineAudioContext(2, 1, 32000);
      const buffer = await this.decoder.decodeAudioData(bytes);
      if (request.signal.aborted) throw new Error('Загрузка отменена');
      if (this.requested === id) this.ready = prepareLoop(id, buffer);
    } catch {
      if (this.requested === id && (!request.signal.aborted || timedOut)) {
        this.failed = !this.active;
        this.retryAt = this.context.currentTime + 10;
      }
    } finally {
      clearTimeout(timeout);
      if (this.pending === request) this.pending = null;
    }
  }

  update(playing: boolean, region: number, mode: MusicMode): void {
    const at = this.context.currentTime;
    if (!playing) {
      if (this.voice) {
        for (const voice of this.fading) this.fadeOut(voice, at, 0.035);
        this.stop(at, 0.035);
      }
      return;
    }
    const id = soundtrack(region, mode);
    if (this.requested !== id) {
      this.requested = id;
      this.pending?.abort();
      this.ready = null;
      this.retryAt = 0;
    }

    // Предыдущая тема продолжает играть, даже если новая грузится медленно.
    if (this.ready) {
      const crossfade = this.voice !== null;
      if (crossfade) this.stop(at, 0.85);
      this.active = this.ready;
      this.ready = null;
      this.failed = false;
      this.start(this.active, at, mode, crossfade ? 0.85 : 0.18);
    }
    if (this.active && !this.voice) this.start(this.active, at, mode, 0.075);
    if (this.active?.id !== id) {
      // Не загружаем третий буфер, пока звучат первые два.
      if (!this.pending && !this.fading.size && at >= this.retryAt) void this.load(id);
    } else if (this.voice && this.voice.volume !== volumeFor(mode)) {
      this.voice.volume = volumeFor(mode);
      fade(this.voice.gain, this.voice.volume, at, 0.25);
    }
  }

  private start(loop: Loop, at: number, mode: MusicMode, duration: number): void {
    const source = this.context.createBufferSource();
    source.buffer = loop.buffer;
    source.loop = true;
    source.loopStart = loop.start;
    source.loopEnd = loop.end;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.bus);
    const volume = volumeFor(mode);
    fade(gain, volume, at, duration);
    const offset = this.positions.get(loop.id) ?? loop.start;
    this.voice = { source, gain, began: at, offset, volume };
    source.start(at, offset);
  }

  private stop(at: number, duration: number): void {
    const voice = this.voice;
    const loop = this.active;
    if (!voice || !loop) return;
    const elapsed = voice.offset - loop.start + at - voice.began;
    this.positions.set(loop.id, loop.start + (elapsed % (loop.end - loop.start)));
    this.voice = null;
    this.fadeOut(voice, at, duration);
  }

  private fadeOut(voice: Voice, at: number, duration: number): void {
    this.fading.add(voice);
    fade(voice.gain, 0, at, duration);
    voice.source.onended = () => {
      this.fading.delete(voice);
      voice.source.disconnect();
      voice.gain.disconnect();
    };
    voice.source.stop(at + duration);
  }

  private release(voice: Voice): void {
    voice.source.onended = null;
    voice.source.stop();
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  get title(): string {
    const current = this.active?.id;
    if (this.failed) return 'Резервная синтезированная тема';
    return current
      ? `${TRACKS[current].name} · ${TRACKS[current].author}`
      : 'Музыка включится после действия игрока';
  }
  destroy(): void {
    this.requested = null;
    this.pending?.abort();
    for (const voice of this.fading) this.release(voice);
    this.fading.clear();
    if (this.voice) this.release(this.voice);
    this.voice = null;
    this.ready = this.active = null;
    this.decoder = undefined;
    this.positions.clear();
  }
}
