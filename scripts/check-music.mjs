import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});

// Artificial stereo data: sound in one channel, a rest inside the phrase,
// and the same 9.3-second silent tail as the longest gap in the shipped tracks.
function fixture() {
  const sampleRate = 32000;
  const length = sampleRate * 14;
  const channels = [new Float32Array(length), new Float32Array(length)];
  for (let i = 6400; i < 150400; i++) {
    if (i < 72000 || i >= 80000) channels[1][i] = 0.1 + i / length;
  }
  return { sampleRate, length, numberOfChannels: 2, getChannelData: (i) => channels[i] };
}

const oldFetch = globalThis.fetch;
const oldDecoder = globalThis.OfflineAudioContext;
try {
  const { RecordedMusic, prepareLoop, soundtrack } = await vite.ssrLoadModule(
    '/src/game/audio/Soundtrack.ts',
  );
  const { TRACKS } = await vite.ssrLoadModule('/src/game/Constants.ts');
  const { AudioDirector } = await vite.ssrLoadModule('/src/game/audio/AudioDirector.ts');
  for (const id of Object.keys(TRACKS)) {
    const clip = prepareLoop(id, fixture());
    const track = clip.buffer.getChannelData(1);
    assert.equal(clip.end, 4.7);
    assert.ok(clip.start > 0.2 && clip.start < 1.5);
    assert.equal(track[75000], 0);
    assert.ok(track[150399] > 0);
    assert.equal(track[150399], track[Math.round(clip.start * 32000) - 1]);
  }
  const empty = fixture();
  empty.getChannelData(1).fill(0);
  assert.throws(() => prepareLoop('choir-2', empty));
  const flow = {};
  const director = new AudioDirector({
    flow,
    worldState: { area: 'interior', enemies: [] },
    audio: {
      update(_dt, playing, _weather, mode) {
        assert.equal(playing, flow.state !== 'paused');
        assert.equal(mode, 'village');
      },
    },
  });
  for (const state of ['shop', 'loot', 'paused']) {
    flow.state = state;
    director.update(0.016);
  }

  // Use a controllable transport and an audio clock independent of the game clock.
  const sources = [];
  const clock = {
    currentTime: 0,
    createBufferSource: () => ({
      connect(node) {
        return node;
      },
      disconnect() {},
      start(at, offset) {
        this.at = at;
        this.offset = offset;
        sources.push(this);
      },
      stop(at) {
        this.stopAt = at;
      },
    }),
    createGain: () => ({
      gain: {
        value: 0,
        cancelScheduledValues() {},
        setValueAtTime() {},
        linearRampToValueAtTime() {},
      },
      connect() {},
      disconnect() {},
    }),
  };
  const requests = [];
  globalThis.fetch = (_url, { signal }) =>
    new Promise((resolve) => requests.push({ signal, resolve }));
  globalThis.OfflineAudioContext = class {
    async decodeAudioData() {
      return fixture();
    }
  };
  const music = new RecordedMusic(clock, {});
  const tick = (mode, play = true) => music.update(play, 0, mode);
  const deliver = async (ok = true) => {
    requests.shift().resolve({ ok, arrayBuffer: async () => new ArrayBuffer(1) });
    await new Promise((resolve) => setImmediate(resolve));
  };
  tick('boss');
  await deliver();
  tick('boss');
  const first = sources[0];
  assert.ok(first.loop && first.loopEnd === 4.7);
  clock.currentTime = 47;
  tick('rage');
  clock.currentTime += 2;
  tick('rage');
  assert.equal(first.stopAt, undefined);
  assert.equal(sources.length, 1);
  await deliver();
  tick('rage');
  assert.ok(first.stopAt > sources[1].at);
  assert.ok(music.title.startsWith(TRACKS[soundtrack(0, 'rage')].name));
  clock.currentTime += 0.2;
  tick('rage', false);
  for (const source of sources) {
    assert.ok(source.stopAt <= clock.currentTime + 0.05);
    source.onended();
  }
  clock.currentTime += 5;
  tick('rage');
  const resumed = sources.at(-1);
  assert.ok(Math.abs(resumed.offset - resumed.loopStart - 0.2) < 1e-5);
  tick('explore');
  tick('rage');
  assert.ok(requests[0].signal.aborted);
  await deliver();
  tick('rage');
  assert.equal(sources.length, 3);
  tick('boss');
  await deliver(false);
  tick('boss');
  assert.equal(resumed.stopAt, undefined);
  assert.equal(music.failed, false);
  assert.equal(requests.length, 0);
  clock.currentTime += 11;
  tick('boss');
  assert.equal(requests.length, 1);
  music.destroy();
  assert.ok(requests[0].signal.aborted);
  await deliver();
  assert.equal(sources.length, 3);
  const offline = new RecordedMusic(clock, {});
  offline.update(true, 0, 'story');
  await deliver(false);
  assert.ok(offline.failed);
  clock.currentTime += 11;
  offline.update(true, 0, 'story');
  await deliver();
  offline.update(true, 0, 'story');
  assert.equal(offline.failed, false);
  assert.equal(sources.length, 4);
  offline.destroy();
  console.log(
    'VK: loop boundaries, transitions, pause, resume, late responses and load failure OK',
  );
} finally {
  globalThis.fetch = oldFetch;
  globalThis.OfflineAudioContext = oldDecoder;
  await vite.close();
}
