import {
  VideoPresets, createLocalTracks, type AudioCaptureOptions, type LocalTrack, type RoomOptions,
  type VideoCaptureOptions,
} from 'livekit-client';
import type { CallKind } from '@/lib/api';

/**
 * How calls capture and send picture and sound.
 *
 * The picture is 720p at 30 frames a second, with two smaller copies sent
 * alongside so a weak connection drops to one of those instead of freezing.
 * The voice is cleaned up on the device, sent at 48 kbps (twice the usual for
 * speech) with redundancy, so a lost packet is filled in rather than heard,
 * and given network priority over the picture.
 */
export const AUDIO: AudioCaptureOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  // stronger removal of background voices, on the devices that have it
  voiceIsolation: { ideal: true },
  channelCount: 1,
  sampleRate: 48000,
};

export const VIDEO: VideoCaptureOptions = {
  resolution: VideoPresets.h720.resolution,
  facingMode: 'user',
};

export const ROOM: RoomOptions = {
  // 'screen': a sharp phone display is sent the sharp picture, not the small one
  adaptiveStream: { pixelDensity: 'screen' },
  dynacast: true,
  audioCaptureDefaults: AUDIO,
  videoCaptureDefaults: VIDEO,
  publishDefaults: {
    simulcast: true,
    videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
    videoEncoding: { maxBitrate: 2_500_000, maxFramerate: 30, priority: 'medium' },
    // short of bandwidth, give up a little sharpness and a little smoothness
    // rather than all of either
    degradationPreference: 'balanced',
    audioPreset: { maxBitrate: 48_000, priority: 'high' },
    red: true,
  },
};

export type MediaProblem = 'blocked' | 'no-mic' | 'in-use' | 'unsupported';

export class MediaError extends Error {
  problem: MediaProblem;

  constructor(problem: MediaProblem) {
    super(problem);
    this.problem = problem;
  }
}

/**
 * Ask for the microphone, and the camera on a video call. One request for
 * both, so the browser asks once. A device with no camera still joins with
 * its microphone.
 */
export async function askForMedia(kind: CallKind, withCamera = true): Promise<LocalTrack[]> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MediaError('unsupported');
  const video = kind === 'video' && withCamera;
  try {
    return await createLocalTracks({ audio: AUDIO, video: video ? VIDEO : false });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MediaError('blocked');
    if (video && (name === 'NotFoundError' || name === 'OverconstrainedError')) return askForMedia(kind, false);
    if (name === 'NotReadableError' || name === 'AbortError') throw new MediaError('in-use');
    throw new MediaError('no-mic');
  }
}
