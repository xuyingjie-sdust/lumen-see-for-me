export type MemoryMode = 'auto' | 'low' | 'full';

export type DeviceCaps = {
  deviceMemory: number | null;
  webgpu: boolean;
  ios: boolean;
  lowMemory: boolean;
};

export type NavigatorLike = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  deviceMemory?: number;
  gpu?: unknown;
};

export function detectCaps(nav: NavigatorLike): DeviceCaps {
  const deviceMemory = typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null;
  const webgpu = nav.gpu != null;
  const ua = nav.userAgent ?? '';
  const ios =
    /iPad|iPhone|iPod/.test(ua) ||
    (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
  const lowMemory = ios || !webgpu || (deviceMemory !== null && deviceMemory <= 4);
  return { deviceMemory, webgpu, ios, lowMemory };
}

export function resolveMemoryMode(mode: MemoryMode, caps: DeviceCaps): 'low' | 'full' {
  if (mode === 'low') return 'low';
  if (mode === 'full') return 'full';
  return caps.lowMemory ? 'low' : 'full';
}

export function currentMemoryTier(): 'low' | 'full' {
  let mode: MemoryMode = 'auto';
  try {
    const saved = localStorage.getItem('lumen.memoryMode');
    if (saved === 'low' || saved === 'full' || saved === 'auto') mode = saved;
  } catch {
    mode = 'auto';
  }
  if (typeof navigator === 'undefined') return resolveMemoryMode(mode, detectCaps({}));
  const nav = navigator as Navigator & { deviceMemory?: number; gpu?: unknown };
  return resolveMemoryMode(
    mode,
    detectCaps({
      userAgent: nav.userAgent,
      platform: nav.platform,
      maxTouchPoints: nav.maxTouchPoints,
      deviceMemory: nav.deviceMemory,
      gpu: nav.gpu,
    }),
  );
}
export function hapticsAllowed(enabled: boolean, reducedMotion: boolean): boolean {
  return enabled && !reducedMotion;
}
