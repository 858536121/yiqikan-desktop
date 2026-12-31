import type * as RTC from 'react-native-webrtc';
import type { ManagedVoiceCall, OpenManagedVoice } from '@yiqikan/shared';
import type { AudioSessionState } from './ios-audio-session';
import { emptyVoiceStats, normalizeVoiceReconnectReason } from './voice-types';
import type { VoiceDiagnostics, VoiceReconnectEvent, VoiceReconnectReason, VoiceStats, VoiceStatus } from './voice-types';

interface Ports {
  rtc: typeof RTC;
  openManagedVoice?: OpenManagedVoice;
  activate: () => Promise<AudioSessionState | undefined>;
  deactivate: () => Promise<void> | undefined;
  snapshot: () => Promise<AudioSessionState | undefined>;
  recover: (retry: boolean) => Promise<AudioSessionState | undefined> | undefined;
  restartAudio?: () => Promise<AudioSessionState | undefined> | undefined;
  status: (status: VoiceStatus, error?: string) => void;
  stats: (stats: VoiceStats) => void;
  remotePeers?: (peerIds: string[]) => void;
  diagnostics: (value: VoiceDiagnostics) => void;
  log: (type: string, payload: unknown) => void;
  onReconnectEvent?: (event: Omit<VoiceReconnectEvent, 'source'>) => void;
}
const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g,
  c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, '+');
// The existing SFU expects base64 of the URI-encoded name, rather than raw UTF-8.
export function nativeVoiceName(uid: string, name: string): string {
  const value = encodeURIComponent(name || 'User'), alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < value.length; i += 3) {
    const a = value.charCodeAt(i), b = value.charCodeAt(i + 1), c = value.charCodeAt(i + 2);
    result += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)] +
      (Number.isNaN(b) ? '=' : alphabet[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)]) +
      (Number.isNaN(c) ? '=' : alphabet[c & 63]);
  }
  return encode(`${uid}:${result}`);
}
const fingerprint = (sdp: string) => sdp.split('\r\n').filter(line => /^(m=|a=ssrc:|a=mid:)/.test(line)).join(';');
const VOICE_OPUS_MAX_BITRATE = 32_000;
const VOICE_OPUS_PTIME_MS = 20;
const OPUS_FMTP_OVERRIDES: ReadonlyArray<readonly [string, string]> = [
  ['usedtx', '0'],
  ['maxaveragebitrate', String(VOICE_OPUS_MAX_BITRATE)],
  ['stereo', '0'],
  ['sprop-stereo', '0'],
  ['useinbandfec', '1'],
];
function tuneRemoteOpusSdp(sdp: string): string {
  if (!sdp || typeof sdp !== 'string') return sdp;
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  const trailingEol = sdp.endsWith(eol);
  const lines = sdp.split(/\r?\n/);
  if (trailingEol && lines[lines.length - 1] === '') lines.pop();
  const sections: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line.startsWith('m=')) { sections.push(current); current = [line]; }
    else current.push(line);
  }
  sections.push(current);
  const out: string[] = [];
  const defaultParams = OPUS_FMTP_OVERRIDES.map(([k, v]) => `${k}=${v}`).join(';');
  for (const section of sections) {
    if (!section.length || !section[0].startsWith('m=audio ')) { out.push(...section); continue; }
    const opusPts = new Set<string>();
    let maxPtime: number | null = null;
    for (const line of section) {
      const rtpmap = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i.exec(line);
      if (rtpmap) opusPts.add(rtpmap[1]);
      const mp = /^a=maxptime:(\d+)/i.exec(line);
      if (mp) maxPtime = Number(mp[1]);
    }
    if (!opusPts.size) { out.push(...section); continue; }
    const handledFmtp = new Set<string>();
    let hasPtime = false;
    const tuned: string[] = [];
    for (const line of section) {
      if (/^a=ptime:\d+/i.test(line)) {
        hasPtime = true;
        tuned.push(maxPtime !== null && maxPtime < VOICE_OPUS_PTIME_MS ? line : `a=ptime:${VOICE_OPUS_PTIME_MS}`);
        continue;
      }
      const fmtp = /^a=fmtp:(\d+)\s*(.*)$/i.exec(line);
      if (fmtp && opusPts.has(fmtp[1])) {
        const pt = fmtp[1];
        handledFmtp.add(pt);
        const kv = new Map<string, string>();
        for (const part of fmtp[2].split(';')) {
          const trimmed = part.trim();
          if (!trimmed) continue;
          const eq = trimmed.indexOf('=');
          if (eq === -1) kv.set(trimmed, '');
          else kv.set(trimmed.slice(0, eq).trim().toLowerCase(), trimmed.slice(eq + 1).trim());
        }
        for (const [k, v] of OPUS_FMTP_OVERRIDES) kv.set(k, v);
        tuned.push(`a=fmtp:${pt} ${Array.from(kv.entries()).map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';')}`);
        continue;
      }
      tuned.push(line);
    }
    const withMissingFmtp: string[] = [];
    for (const line of tuned) {
      withMissingFmtp.push(line);
      const rtpmap = /^a=rtpmap:(\d+)\s+opus\/48000(?:\/\d+)?/i.exec(line);
      if (rtpmap && opusPts.has(rtpmap[1]) && !handledFmtp.has(rtpmap[1])) {
        handledFmtp.add(rtpmap[1]);
        withMissingFmtp.push(`a=fmtp:${rtpmap[1]} ${defaultParams}`);
      }
    }
    if (!hasPtime && (maxPtime === null || maxPtime >= VOICE_OPUS_PTIME_MS)) {
      withMissingFmtp.push(`a=ptime:${VOICE_OPUS_PTIME_MS}`);
    }
    out.push(...withMissingFmtp);
  }
  return out.join(eol) + (trailingEol ? eol : '');
}
async function applyNativeSenderBitrate(sender: RTC.RTCRtpSender | null | undefined) {
  const s = sender as unknown as { getParameters?: () => { encodings?: Array<{ maxBitrate?: number }> }; setParameters?: (p: unknown) => Promise<void> } | null | undefined;
  if (!s || typeof s.getParameters !== 'function' || typeof s.setParameters !== 'function') return;
  try {
    const params = s.getParameters();
    if (!params) return;
    const encodings = Array.isArray(params.encodings) && params.encodings.length ? params.encodings : [{}];
    let changed = !Array.isArray(params.encodings) || params.encodings.length === 0;
    for (const enc of encodings) {
      if (enc.maxBitrate !== VOICE_OPUS_MAX_BITRATE) { enc.maxBitrate = VOICE_OPUS_MAX_BITRATE; changed = true; }
    }
    if (changed) { params.encodings = encodings; await s.setParameters(params); }
  } catch {}
}
// The SDK's vendored EventTarget is present at runtime but lacks a declaration.
function listen<T>(target: object, type: string, callback: (event: T) => void) {
  (target as { addEventListener(type: string, callback: (event: T) => void): void }).addEventListener(type, callback);
}
interface AudioStats {
  type: string; kind?: string; mediaType?: string; audioLevel?: number;
  bytesSent?: number; bytesReceived?: number; packetsReceived?: number; totalAudioEnergy?: number;
  totalSamplesReceived?: number;
  trackIdentifier?: string; trackId?: string; receiverId?: string;
}

const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_BACKOFF_MS = [0, 1500, 3500, 6000, 9000];

export class NativeVoiceEngine {
  private epoch = 0;
  private active = false;
  private audioOwned = false;
  private connected = false;
  private hasEstablished = false;
  private interrupted = false;
  private diagnosticsEnabled = false;
  private muted = false;
  private deafened = false;
  private volume = 1;
  private pc: RTC.RTCPeerConnection | null = null;
  private microphoneSender: RTC.RTCRtpSender | null = null;
  private stream: RTC.MediaStream | null = null;
  private remote = new Map<string, { peer: string; track: RTC.MediaStreamTrack }>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private controllers = new Set<AbortController>();
  private connectionTimer: ReturnType<typeof setTimeout> | null = null;
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private subscribeTimer: ReturnType<typeof setTimeout> | null = null;
  private triggerSubscribe: (() => void) | null = null;
  private identity: { room: string; uid: string; name: string; managedInstanceId?: string } | null = null;
  private managed: ManagedVoiceCall | null = null;
  private reconnecting = false;
  private reconnectAttempts = 0;
  private reconnectScheduled = false;
  private reconnectNow: (() => void) | null = null;
  private recovery: Promise<void> | null = null;
  private emptySendSamples = 0;
  private audioRestartAttempted = false;
  private audioSessionResetAttempted = false;
  private audioStalled = false;
  private forceRelay = false;
  private lastIceDropAt = 0;
  private iceDisconnectedAt: number | null = null;
  private reconnectCycle: { startedAt: number; reason: VoiceReconnectReason; attempts: number } | null = null;
  constructor(private ports: Ports) {}

  private emitReconnect(event: Omit<VoiceReconnectEvent, 'source'>) {
    try { this.ports.onReconnectEvent?.(event); } catch {}
  }

  private current(epoch: number) { return this.active && this.epoch === epoch; }
  private later(callback: () => void, delay: number) {
    const id = setTimeout(() => { this.timers.delete(id); callback(); }, delay);
    this.timers.add(id); return id;
  }
  private cancelTimer(id: ReturnType<typeof setTimeout> | null) { if (id) { clearTimeout(id); this.timers.delete(id); } }
  private releaseStream() {
    const stream = this.stream;
    this.stream = null;
    if (stream) { stream.getTracks().forEach(track => track.stop()); stream.release(); }
  }
  private emitRemotePeers() {
    if (!this.ports.remotePeers) return;
    const ids = Array.from(new Set(Array.from(this.remote.values(), item => item.peer)));
    this.ports.remotePeers(ids);
  }
  nudgeSubscribe() {
    this.triggerSubscribe?.();
  }
  private clear(keepAudio = false) {
    this.active = false; this.connected = false; this.epoch++;
    this.reconnecting = false;
    this.reconnectScheduled = false;
    this.reconnectNow = null;
    if (!keepAudio) { this.reconnectAttempts = 0; this.hasEstablished = false; }
    this.timers.forEach(clearTimeout); this.timers.clear();
    this.connectionTimer = this.disconnectTimer = this.subscribeTimer = null;
    this.triggerSubscribe = null;
    this.controllers.forEach(c => c.abort()); this.controllers.clear(); this.recovery = null;
    if (!keepAudio) { this.managed?.close(); this.managed = null; }
    this.emptySendSamples = 0;
    this.iceDisconnectedAt = null;
    if (!keepAudio) {
      this.audioRestartAttempted = false;
      this.audioSessionResetAttempted = false;
      this.audioStalled = false;
      this.forceRelay = false;
      this.lastIceDropAt = 0;
      this.reconnectCycle = null;
    }
    this.pc?.close(); this.pc = null;
    this.microphoneSender = null;
    if (!keepAudio) this.releaseStream();
    this.remote.clear(); this.emitRemotePeers(); this.ports.stats(emptyVoiceStats());
    if (!keepAudio && this.audioOwned) { this.audioOwned = false; void this.ports.deactivate()?.catch(() => {}); }
  }
  leave() {
    if (this.reconnectCycle) {
      const cycle = this.reconnectCycle;
      this.reconnectCycle = null;
      this.emitReconnect({ outcome: 'cancelled', reason: cycle.reason, elapsedMs: Math.max(0, Date.now() - cycle.startedAt), attempt: cycle.attempts });
    }
    this.identity = null; this.clear(); this.ports.status('idle');
  }
  private fail(epoch: number, message: string) {
    if (!this.current(epoch)) return;
    if (this.reconnectCycle) {
      const cycle = this.reconnectCycle;
      this.reconnectCycle = null;
      this.emitReconnect({ outcome: 'failure', reason: cycle.reason, elapsedMs: Math.max(0, Date.now() - cycle.startedAt), attempt: cycle.attempts });
    }
    this.clear(); this.ports.status('error', message);
  }
  private step(message: string) { this.ports.log('CONNECTION_STEP', { message }); }
  private async rpc(epoch: number, method: string, params: unknown[]) {
    if (!this.current(epoch)) throw new Error('Cancelled');
    if (this.managed) return this.managed.signal(method, params);
    const controller = new AbortController(); this.controllers.add(controller);
    const timeout = this.later(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://api.videotogether.cn/kraken', { method: 'POST',
        headers: { 'Content-Type': 'text/plain' }, signal: controller.signal,
        body: JSON.stringify({ id: `native-${epoch}-${Date.now()}-${Math.random().toString(36).slice(2)}`, method, params }) });
      if (!response.ok) throw new Error(`RPC ${method} HTTP ${response.status}`);
      const reply = await response.json();
      if (!this.current(epoch)) throw new Error('Cancelled');
      // Codes are useful for diagnosing expired publishers; never log server
      // messages which can echo SDP, ICE credentials or member identities.
      if (reply.error) throw new Error(`RPC ${method} failed${typeof reply.error.code === 'number' ? ` (${reply.error.code})` : ''}`);
      return reply;
    } finally { this.cancelTimer(timeout); this.controllers.delete(controller); }
  }
  async join(room: string, uid: string, name: string, reconnect = false, managedInstanceId?: string): Promise<void> {
    this.clear(reconnect); this.active = true;
    this.reconnecting = reconnect;
    const epoch = this.epoch, current = () => this.current(epoch);
    this.identity = { room, uid, name, managedInstanceId };
    this.ports.status(reconnect ? 'reconnecting' : 'connecting');
    try {
      if (!room || !uid) throw new Error('缺少房间或用户身份');
      if (!this.muted && !this.stream) {
        const granted = await this.ports.rtc.permissions.request({ name: 'microphone' });
        if (!current()) return;
        if (!granted) throw new Error('请允许麦克风权限后重新开启语音');
      }
      if (managedInstanceId && !this.managed?.isCurrent()) {
        if (!this.ports.openManagedVoice) throw new Error('当前语音暂不可用，请稍后重试');
        if (reconnect && this.ports.openManagedVoice.waitForReady) {
          const ready = await this.ports.openManagedVoice.waitForReady(8000);
          if (!current()) return;
          if (!ready) throw new Error('房间连接已断开，请重连后再试');
        }
        this.managed?.close();
        this.managed = this.ports.openManagedVoice(managedInstanceId);
      }
      this.connectionTimer = this.later(() => {
        if (!current()) return;
        if ((reconnect || this.hasEstablished) && this.scheduleReconnect('timeout')) return;
        this.fail(epoch, '原生语音连接超时，请重试');
      }, 15000);
      const route = this.managed ? await this.managed.ready : undefined;
      if (!current()) return;
      const rname = encode(room), uname = nativeVoiceName(uid, name);
      this.step('原生 WebRTC：正在获取 TURN');
      const turn = await this.rpc(epoch, 'turn', [uname]);
      if (!current()) return;
      const configuration: NonNullable<ConstructorParameters<typeof RTC.RTCPeerConnection>[0]> = { bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' };
      if (Array.isArray(turn.data) && turn.data.length) { configuration.iceServers = turn.data; configuration.iceTransportPolicy = 'relay'; }
      const useRelayFallback = Boolean(route?.provider === 'kraken' && this.forceRelay && configuration.iceServers?.length);
      if (route?.provider === 'kraken' && !useRelayFallback) configuration.iceTransportPolicy = 'all';
      if (useRelayFallback) {
        this.ports.log('ICE_RELAY_FALLBACK', { attempt: this.reconnectAttempts, audioStalled: this.audioStalled });
      }
      if (route?.provider === 'videotogether' && !configuration.iceServers?.length) throw new Error('语音中继服务暂不可用，请重试');
      this.step('原生 WebRTC：正在初始化混音会话');
      if (reconnect && this.audioStalled && this.audioRestartAttempted && !this.audioSessionResetAttempted) {
        this.audioSessionResetAttempted = true;
        this.ports.log('AUDIO_SESSION_RESET', { reason: 'stalled-outbound-rtp-reconnect', attempt: 1 });
        this.releaseStream();
        if (this.audioOwned) {
          this.audioOwned = false;
          await this.ports.deactivate()?.catch(() => {});
          if (!current()) return;
        }
      }
      if (!this.audioOwned) {
        this.audioOwned = true;
        const state = await this.ports.activate();
        if (!current()) return;
        this.ports.log('NATIVE_ACTIVATION_RESULT', state);
        if (!state?.nativeVoice) throw new Error('当前安装包缺少语音配置，请更新 App 后重试');
        if (state.interrupted) throw new Error('系统音频仍被中断，请结束其他通话后重试');
        this.interrupted = false;
      }
      if (!current()) return;
      const pc = new this.ports.rtc.RTCPeerConnection(configuration); this.pc = pc;
      let ucid = '', pending: unknown[] = [], offerFingerprint = '';
      let hasConnected = false;
      listen<{ candidate: RTC.RTCIceCandidate | null }>(pc, 'icecandidate', event => {
        if (!current() || !event.candidate) return;
        const candidate = event.candidate.toJSON();
        if (!ucid) pending.push(candidate);
        else void this.rpc(epoch, 'trickle', [rname, uname, ucid, JSON.stringify(candidate)]).catch(() => {});
      });
      listen(pc, 'iceconnectionstatechange', () => {
        if (!current()) return;
        const state = pc.iceConnectionState;
        this.step(`原生 ICE：${state}`);
        if (state === 'connected' || state === 'completed') {
          this.cancelTimer(this.connectionTimer); this.cancelTimer(this.disconnectTimer);
          this.connectionTimer = this.disconnectTimer = null;
          if (this.iceDisconnectedAt !== null) {
            const elapsedMs = Math.max(0, Date.now() - this.iceDisconnectedAt);
            this.iceDisconnectedAt = null;
            this.emitReconnect({ outcome: 'recovered', reason: 'ice_disconnected', elapsedMs });
          }
          if (this.reconnectCycle) {
            const cycle = this.reconnectCycle;
            this.reconnectCycle = null;
            this.emitReconnect({ outcome: 'success', reason: cycle.reason, elapsedMs: Math.max(0, Date.now() - cycle.startedAt), attempt: cycle.attempts });
          }
          this.connected = true; this.reconnecting = false;
          if (!this.audioStalled) this.reconnectAttempts = 0;
          this.hasEstablished = true;
          if (!hasConnected) { hasConnected = true; this.ports.status('connected'); }
        } else if (state === 'disconnected') {
          this.connected = false; this.ports.stats(emptyVoiceStats());
          if (this.disconnectTimer === null && !this.reconnecting) {
            if (this.iceDisconnectedAt === null) this.iceDisconnectedAt = Date.now();
            this.disconnectTimer = this.later(() => {
              this.disconnectTimer = null;
              if (current() && pc.iceConnectionState === 'disconnected') this.reconnect('ice-disconnected');
            }, 3500);
          }
        } else if (state === 'failed') {
          this.iceDisconnectedAt = null;
          this.reconnect('ice-failed');
        }
      });
      listen(pc, 'connectionstatechange', () => { if (current() && pc.connectionState === 'failed') { this.iceDisconnectedAt = null; this.reconnect('ice-failed'); } });
      listen<{ track: RTC.MediaStreamTrack; streams: RTC.MediaStream[] }>(pc, 'track', event => {
        if (!current() || event.track.kind !== 'audio') return;
        const stream = event.streams[0];
        if (!stream) { event.track.enabled = false; return; }
        let raw = '';
        try { raw = decodeURIComponent(stream.id.replace(/\+/g, ' ')); } catch { event.track.enabled = false; return; }
        const colon = raw.lastIndexOf(':'), peer = colon < 0 ? raw : raw.slice(0, colon);
        if (peer === uid || raw.startsWith(`${uid}:`) || this.stream?.getTracks().some(t => t.id === event.track.id)) {
          event.track.enabled = false; return;
        }
        this.remote.set(event.track.id, { peer, track: event.track }); this.applyOutput(); this.emitRemotePeers();
        listen(event.track, 'ended', () => { if (current()) { this.remote.delete(event.track.id); this.emitRemotePeers(); } });
        // The native SDK removes receivers from the stream without ending the track.
        listen<{ track: RTC.MediaStreamTrack }>(stream, 'removetrack', removed => {
          if (current()) { this.remote.delete(removed.track.id); this.emitRemotePeers(); }
        });
      });
      let stream = this.stream;
      if (!this.muted && !stream?.getAudioTracks().some(track => track.readyState === 'live')) {
        this.releaseStream();
        this.step('原生 WebRTC：正在开启麦克风');
        const captured = await this.ports.rtc.mediaDevices.getUserMedia({ audio: true, video: false });
        if (!current()) { captured.getTracks().forEach(track => track.stop()); captured.release(); return; }
        this.stream = captured;
        stream = captured;
        this.watchMicrophone(captured);
      }
      const track = stream?.getAudioTracks().find(track => track.readyState === 'live');
      if (track && stream) {
        track.enabled = !this.muted;
        this.microphoneSender = pc.addTrack(track, stream);
      } else {
        if (!this.muted) throw new Error('未获取到原生麦克风音轨');
        this.microphoneSender = pc.addTransceiver('audio', { direction: 'sendonly' }).sender;
      }
      this.step('原生 WebRTC：正在发布本地音轨');
      const offer = await pc.createOffer({}); if (!current()) return;
      await pc.setLocalDescription(offer); if (!current()) return;
      const published = await this.rpc(epoch, 'publish', [rname, uname, JSON.stringify(pc.localDescription?.toJSON())]);
      if (!current()) return;
      const jsep = published.data?.jsep && JSON.parse(published.data.jsep);
      if (!jsep || jsep.type !== 'answer' || typeof jsep.sdp !== 'string') throw new Error('SFU 未返回有效 Answer');
      const setTunedRemote = async (desc: { type: string; sdp: string }) => {
        const tunedSdp = tuneRemoteOpusSdp(desc.sdp);
        if (tunedSdp !== desc.sdp) {
          try {
            await pc.setRemoteDescription(new this.ports.rtc.RTCSessionDescription({ type: desc.type, sdp: tunedSdp }));
            return;
          } catch {}
        }
        await pc.setRemoteDescription(new this.ports.rtc.RTCSessionDescription(desc));
      };
      await setTunedRemote(jsep); if (!current()) return;
      void applyNativeSenderBitrate(this.microphoneSender);
      ucid = published.data.track;
      if (!ucid) throw new Error('SFU 未返回语音发布标识');
      for (const candidate of pending) void this.rpc(epoch, 'trickle', [rname, uname, ucid, JSON.stringify(candidate)]).catch(() => {});
      pending = [];
      let subscribeInFlight = false;
      let subscribeQueued = false;
      let expiredSubscribes = 0;
      let fastPollUntil = Date.now() + 12_000;
      const scheduleSubscribe = () => {
        if (!current()) return;
        this.cancelTimer(this.subscribeTimer);
        const fast = this.remote.size === 0 && Date.now() < fastPollUntil;
        this.subscribeTimer = this.later(() => {
          this.subscribeTimer = null;
          void subscribe();
        }, fast ? 450 : 3000);
      };
      const subscribe = async () => {
        if (!current()) return;
        if (subscribeInFlight) {
          subscribeQueued = true;
          return;
        }
        subscribeInFlight = true;
        this.cancelTimer(this.subscribeTimer);
        this.subscribeTimer = null;
        try {
          const reply = await this.rpc(epoch, 'subscribe', [rname, uname, ucid]); if (!current()) return;
          expiredSubscribes = 0;
          const remote = reply.data?.jsep && JSON.parse(reply.data.jsep);
          if (remote?.type === 'offer' && typeof remote.sdp === 'string') {
            const next = fingerprint(remote.sdp);
            if (next && next !== offerFingerprint) {
              await setTunedRemote(remote); if (!current()) return;
              const answer = await pc.createAnswer(); if (!current()) return;
              await pc.setLocalDescription(answer); if (!current()) return;
              await this.rpc(epoch, 'answer', [rname, uname, ucid, JSON.stringify({ type: answer.type, sdp: answer.sdp })]);
              if (!current()) return; offerFingerprint = next;
              void applyNativeSenderBitrate(this.microphoneSender);
            }
          }
        } catch (error) {
          if (current()) {
            this.ports.log('SIGNAL_WARNING', { message: '原生订阅暂时失败，将重试',
              error: /^RPC /.test((error as Error).message) ? (error as Error).message : (error as Error).name,
              signalingState: pc.signalingState });
            if (this.managed && !this.managed.isCurrent()) {
              expiredSubscribes++;
              if (expiredSubscribes >= 3) {
                subscribeInFlight = false;
                this.scheduleReconnect('signaling-expired');
                return;
              }
            } else {
              expiredSubscribes = 0;
            }
          }
        } finally {
          subscribeInFlight = false;
        }
        if (!current()) return;
        if (subscribeQueued) {
          subscribeQueued = false;
          void subscribe();
        } else {
          scheduleSubscribe();
        }
      };
      this.triggerSubscribe = () => {
        if (!current()) return;
        fastPollUntil = Date.now() + 8_000;
        void subscribe();
      };
      void subscribe(); void this.pollStats(epoch, pc);
      // publish/Answer only establishes signalling. ICE alone sets connected.
    } catch (error) {
      if (!current()) return;
      const err = error as Error;
      const isPermanent = err.name === 'NotAllowedError' || err.name === 'SecurityError' ||
        /麦克风权限|缺少语音|系统音频仍被中断/.test(err.message || '');
      if ((reconnect || this.hasEstablished) && !isPermanent && this.scheduleReconnect(err.message)) return;
      this.fail(epoch, err.name === 'NotAllowedError' || err.name === 'SecurityError' ? '麦克风权限被拒绝，请在系统设置中允许' :
        err.message || '原生语音连接失败');
    }
  }
  private scheduleReconnect(reason?: string): boolean {
    if (!this.active || !this.identity || this.reconnectScheduled) return false;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return false;
    const delay = RECONNECT_BACKOFF_MS[this.reconnectAttempts] ?? 3500;
    this.reconnectAttempts++;
    this.iceDisconnectedAt = null;
    const normalized = normalizeVoiceReconnectReason(reason);
    if (normalized === 'network_change') {
      this.forceRelay = false;
      this.lastIceDropAt = 0;
    } else if (normalized === 'ice_disconnected' || normalized === 'ice_failed') {
      const now = Date.now();
      if (
        this.reconnectAttempts >= 2 ||
        (this.audioStalled && this.audioSessionResetAttempted) ||
        (this.lastIceDropAt > 0 && now - this.lastIceDropAt <= 90_000)
      ) {
        this.forceRelay = true;
      }
      this.lastIceDropAt = now;
    }
    if (!this.reconnectCycle) {
      this.reconnectCycle = { startedAt: Date.now(), reason: normalized, attempts: this.reconnectAttempts };
      this.emitReconnect({ outcome: 'request', reason: normalized, attempt: this.reconnectAttempts });
    } else {
      this.reconnectCycle.attempts = this.reconnectAttempts;
    }
    const { room, uid, name, managedInstanceId } = this.identity;
    this.ports.log('RECONNECT_SCHEDULED', { attempt: this.reconnectAttempts, maxAttempts: MAX_RECONNECT_ATTEMPTS, delayMs: delay, reason });
    if (delay === 0) {
      void this.join(room, uid, name, true, managedInstanceId);
      return true;
    }
    this.clear(true);
    this.active = true;
    this.reconnecting = true;
    this.reconnectScheduled = true;
    this.ports.status('reconnecting');
    const epoch = this.epoch;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (!this.current(epoch)) return;
      this.cancelTimer(timerId);
      timerId = null;
      this.reconnectScheduled = false;
      this.reconnectNow = null;
      void this.join(room, uid, name, true, managedInstanceId);
    };
    this.reconnectNow = fire;
    timerId = this.later(fire, delay);
    return true;
  }
  handleTransportReconnect() {
    if (!this.active || !this.identity) return;
    if (this.reconnectScheduled && this.reconnectNow) {
      this.ports.log('RECONNECT_NUDGED', { reason: 'transport-reconnected' });
      this.reconnectNow();
      return;
    }
    if (this.identity.managedInstanceId && this.managed && !this.managed.isCurrent()) {
      this.ports.log('SIGNALING_REBIND', { reason: 'transport-reconnected' });
      this.scheduleReconnect('signaling-rebind');
    }
  }
  checkConnection(reason: string) {
    if (!this.active || !this.identity) return;
    if (this.reconnectScheduled && this.reconnectNow) {
      this.ports.log('RECONNECT_NUDGED', { reason });
      this.reconnectNow();
      return;
    }
    if (this.identity.managedInstanceId && this.managed && !this.managed.isCurrent()) {
      this.ports.log('SIGNALING_REBIND', { reason });
      this.scheduleReconnect(reason);
      return;
    }
    const pc = this.pc;
    if (!pc) return;
    const epoch = this.epoch;
    if (pc.iceConnectionState === 'failed' || pc.connectionState === 'failed') {
      this.iceDisconnectedAt = null;
      this.reconnect('ice-failed');
    } else if (pc.iceConnectionState === 'disconnected' && this.disconnectTimer === null && !this.reconnecting) {
      if (this.iceDisconnectedAt === null) this.iceDisconnectedAt = Date.now();
      this.disconnectTimer = this.later(() => {
        this.disconnectTimer = null;
        if (this.current(epoch) && this.pc === pc && pc.iceConnectionState === 'disconnected') this.reconnect('ice-disconnected');
      }, 3500);
    }
  }
  private reconnect(reason = 'ice-failed') {
    if (!this.active || !this.identity || this.reconnectScheduled) return;
    if (!this.scheduleReconnect(reason)) {
      this.fail(this.epoch, '语音连接已断开，请重新呼叫');
    }
  }
  private applyOutput() {
    this.remote.forEach(({ track }) => {
      track.enabled = !this.deafened;
      track._setVolume(this.deafened ? 0 : this.volume);
    });
  }
  setMuted(value: boolean) { this.muted = value; this.stream?.getAudioTracks().forEach(t => { t.enabled = !value; }); }
  private watchMicrophone(stream: RTC.MediaStream) {
    stream.getAudioTracks().forEach(track => listen(track, 'ended', () => {
      if (this.stream === stream && this.pc && !this.muted) this.fail(this.epoch, '原生麦克风已停止，请重新连接');
    }));
  }
  async enableMicrophone() {
    const epoch = this.epoch;
    const sender = this.microphoneSender;
    if (!sender || !this.current(epoch)) return false;
    if (this.stream?.getAudioTracks().some(track => track.readyState === 'live')) {
      this.setMuted(false);
      return true;
    }
    let captured: RTC.MediaStream | undefined;
    try {
      captured = await this.ports.rtc.mediaDevices.getUserMedia({ audio: true, video: false });
      if (!this.current(epoch)) return false;
      const track = captured.getAudioTracks()[0];
      if (!track) throw new Error('未获取到原生麦克风音轨');
      track.enabled = false;
      await sender.replaceTrack(track);
      void applyNativeSenderBitrate(sender);
      if (!this.current(epoch)) return false;
      // react-native-webrtc can swallow a native replaceTrack failure.
      if (sender.track !== track) throw new Error('无法将麦克风接入当前通话');
      this.releaseStream();
      this.stream = captured;
      this.watchMicrophone(captured);
      captured = undefined;
      this.setMuted(false);
      return true;
    } finally {
      if (captured) {
        captured.getTracks().forEach(track => track.stop());
        captured.release();
      }
    }
  }
  setDeafened(value: boolean) { this.deafened = value; this.applyOutput(); }
  setVolume(value: number) { this.volume = Math.min(10, Math.max(0, value)); this.applyOutput(); }
  setDiagnosticsEnabled(value: boolean) { this.diagnosticsEnabled = value; }
  setInterrupted(value: boolean) { this.interrupted = value; if (value) this.ports.stats(emptyVoiceStats()); }
  async recoverAudioSession(retry: boolean) {
    if (!this.active || this.recovery) return;
    const epoch = this.epoch;
    const operation = (async () => {
      try {
        const state = await this.ports.recover(retry);
        if (!this.current(epoch)) return;
        if (state) { this.interrupted = state.interrupted; this.ports.log('NATIVE_SESSION', state); }
      } catch { if (this.current(epoch)) this.ports.log('RECOVERY_WARNING', { message: '原生音频恢复失败，保留真实中断状态' }); }
    })();
    this.recovery = operation;
    try { await operation; } finally { if (this.recovery === operation) this.recovery = null; }
  }
  private async restartSilentAudio(epoch: number) {
    if (this.audioRestartAttempted || this.recovery || !this.ports.restartAudio) return;
    // One attempt per requested call, including its ICE replacements. Silence,
    // intentional mute and lack of a stats report must not trigger restart loops.
    this.audioRestartAttempted = true;
    this.ports.log('AUDIO_DEVICE_RECOVERY', { reason: 'connected-with-zero-outbound-rtp', attempt: 1 });
    const operation = (async () => {
      try {
        const state = await this.ports.restartAudio!();
        if (this.current(epoch) && state) {
          this.interrupted = state.interrupted;
          this.ports.log('NATIVE_SESSION', state);
        }
      } catch { if (this.current(epoch)) this.ports.log('RECOVERY_WARNING', { message: '原生音频设备重启失败' }); }
    })();
    this.recovery = operation;
    try { await operation; } finally { if (this.recovery === operation) this.recovery = null; }
  }
  private async pollStats(epoch: number, pc: RTC.RTCPeerConnection) {
    try {
      const report: Map<string, AudioStats> = await pc.getStats(); if (!this.current(epoch)) return;
      const state = await this.ports.snapshot(); if (!this.current(epoch)) return;
      if (state) this.interrupted = state.interrupted;
      const stats = emptyVoiceStats(); let inbound: number | null = null, outbound: number | null = null, packets = 0, energy = 0, samples = 0;
      report.forEach(s => {
        if ((s.kind || s.mediaType) !== 'audio') return;
        if (s.type === 'outbound-rtp' && typeof s.bytesSent === 'number') outbound = (outbound ?? 0) + s.bytesSent;
        if (s.type === 'media-source' || s.type === 'outbound-rtp') stats.localVolume = Math.max(stats.localVolume, Number(s.audioLevel) || 0);
        if (s.type === 'inbound-rtp') {
          const identifier = s.trackIdentifier ?? (s.trackId ? report.get(s.trackId)?.trackIdentifier : undefined) ??
            (s.receiverId ? report.get(s.receiverId)?.trackIdentifier : undefined);
          const owned = identifier ? this.remote.get(identifier) : undefined;
          if (!owned) return;
          if (typeof s.bytesReceived === 'number') inbound = (inbound ?? 0) + s.bytesReceived;
          packets += Number(s.packetsReceived) || 0; energy += Number(s.totalAudioEnergy) || 0;
          samples += Number(s.totalSamplesReceived) || 0;
          const level = owned.track.muted || owned.track.readyState === 'ended' ? 0 : Number(s.audioLevel) || 0;
          stats.maxRemoteVolume = Math.max(stats.maxRemoteVolume, level);
          stats.remoteSpeakingByUserId[owned.peer] ||= level > 0.08;
        }
      });
      if (this.muted) stats.localVolume = 0;
      const microphoneEnabled = !!this.stream?.getAudioTracks().some(t => t.enabled && t.readyState !== 'ended');
      if (outbound !== null && outbound > 0) {
        this.audioStalled = false;
        this.reconnectAttempts = 0;
      }
      if (this.connected && !this.interrupted && !this.muted && microphoneEnabled && outbound === 0 &&
          state?.audioEnabled !== false && state?.inputAvailable !== false) this.emptySendSamples++;
      else this.emptySendSamples = 0;
      // A live microphone sends encoded silence too. A permanently zero sender
      // is different from a quiet participant or a stalled remote network.
      if (this.emptySendSamples >= 6) {
        this.audioStalled = true;
        void this.restartSilentAudio(epoch);
      }
      if (this.deafened) { stats.maxRemoteVolume = 0; stats.remoteSpeakingByUserId = {}; }
      stats.isLocalSpeaking = stats.localVolume > 0.08; stats.isRemoteSpeaking = stats.maxRemoteVolume > 0.08;
      this.ports.stats(this.connected && !this.interrupted && state?.nativeAudioRunning ? stats : emptyVoiceStats());
      if (this.diagnosticsEnabled) this.ports.diagnostics({ engine: 'native-webrtc', connectionEpoch: epoch,
        statsSupported: true, inboundBytes: inbound, outboundBytes: outbound, inboundPackets: packets, inboundAudioEnergy: energy,
        audioState: state?.nativeAudioRunning && !this.interrupted ? 'running' : 'stopped', audioCurrentTime: null,
        nativeAudioRunning: !!state?.nativeAudioRunning, systemInterrupted: this.interrupted,
        inboundSamples: samples, microphoneEnabled, audioUnitStartError: state?.audioUnitStartError,
        remoteStreams: this.remote.size, maxRemoteVolume: stats.maxRemoteVolume });
    } catch { if (this.current(epoch)) this.ports.stats(emptyVoiceStats()); }
    if (this.current(epoch)) this.later(() => { void this.pollStats(epoch, pc); }, 500);
  }
}
