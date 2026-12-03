/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */

export type VideoResolutionId = '1080p' | '720p' | '480p' | '360p';

export interface VideoResolutionPreset {
  id: VideoResolutionId;
  shortLabel: string;
  qualityLabel: string;
  width: number;
  height: number;
  videoBps: number;
  audioBps: number;
  fps: number;
}

export const VIDEO_RESOLUTION_ORDER: VideoResolutionId[] = ['1080p', '720p', '480p', '360p'];

export const VIDEO_RESOLUTION_PRESETS: Record<VideoResolutionId, VideoResolutionPreset> = {
  '1080p': {
    id: '1080p',
    shortLabel: '1080p',
    qualityLabel: 'Full HD',
    width: 1920,
    height: 1080,
    videoBps: 6_000_000,
    audioBps: 160_000,
    fps: 30,
  },
  '720p': {
    id: '720p',
    shortLabel: '720p',
    qualityLabel: 'HD',
    width: 1280,
    height: 720,
    videoBps: 3_500_000,
    audioBps: 128_000,
    fps: 30,
  },
  '480p': {
    id: '480p',
    shortLabel: '480p',
    qualityLabel: 'SD',
    width: 854,
    height: 480,
    videoBps: 1_800_000,
    audioBps: 128_000,
    fps: 30,
  },
  '360p': {
    id: '360p',
    shortLabel: '360p',
    qualityLabel: 'Data Saver',
    width: 640,
    height: 360,
    videoBps: 1_000_000,
    audioBps: 96_000,
    fps: 30,
  },
};

export type RtmpPlatformId = 'tiktok' | 'facebook' | 'twitch' | 'youtube';

export const RTMP_PLATFORM_ORDER: RtmpPlatformId[] = ['tiktok', 'facebook', 'twitch', 'youtube'];

export interface RtmpPlatformMeta {
  id: RtmpPlatformId;
  defaultIngestUrl: string;
  accentHex: string;
  labels: {
    ar: string;
    en: string;
    fr: string;
    ru: string;
    zh: string;
  };
}

export const RTMP_PLATFORMS: Record<RtmpPlatformId, RtmpPlatformMeta> = {
  tiktok: {
    id: 'tiktok',
    defaultIngestUrl: 'rtmp://push.tiktokv.com/live/',
    accentHex: '#00f2ea',
    labels: {
      ar: 'تيك توك',
      en: 'TikTok Live',
      fr: 'TikTok Live',
      ru: 'TikTok Live',
      zh: 'TikTok 直播',
    },
  },
  facebook: {
    id: 'facebook',
    defaultIngestUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
    accentHex: '#1877f2',
    labels: {
      ar: 'فيسبوك',
      en: 'Facebook Live',
      fr: 'Facebook Live',
      ru: 'Facebook Live',
      zh: 'Facebook 直播',
    },
  },
  twitch: {
    id: 'twitch',
    defaultIngestUrl: 'rtmp://live.twitch.tv/app/',
    accentHex: '#9146ff',
    labels: {
      ar: 'تويتش',
      en: 'Twitch',
      fr: 'Twitch',
      ru: 'Twitch',
      zh: 'Twitch 直播',
    },
  },
  youtube: {
    id: 'youtube',
    defaultIngestUrl: 'rtmp://a.rtmp.youtube.com/live2/',
    accentHex: '#ff0033',
    labels: {
      ar: 'يوتيوب',
      en: 'YouTube Live',
      fr: 'YouTube Live',
      ru: 'YouTube Live',
      zh: 'YouTube 直播',
    },
  },
};

export interface RtmpTargetConfig {
  platform: RtmpPlatformId;
  enabled: boolean;
  ingestUrl: string;
  streamKey: string;
}

export type BroadcastCaptureSource = 'canvas' | 'screen';

export type BroadcastLifecycleState = 'idle' | 'connecting' | 'live' | 'error';

export type PlatformRelayState = 'idle' | 'ready' | 'streaming' | 'error';

export interface PlatformRelayStatus {
  platform: RtmpPlatformId;
  state: PlatformRelayState;
  detail?: string;
}

export interface StreamRelayCapabilities {
  ok: boolean;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  wsRelayPath: string;
  resolutions: VideoResolutionId[];
  platforms: RtmpPlatformId[];
}

export interface BroadcastTelemetry {
  bytesSent: number;
  elapsedSeconds: number;
  fps: number;
  bitrateKbps: number;
  activePlatforms: RtmpPlatformId[];
}
