import type { DeviceTier } from '../types/steptrace';

type DeviceNavigator = Navigator & {
  deviceMemory?: number;
  gpu?: { requestAdapter(): Promise<{ features?: ReadonlySet<string> } | null> };
};

let detection: Promise<DeviceTier> | undefined;

export function detectDeviceTier(): Promise<DeviceTier> {
  return detection ??= (async () => {
    const device = navigator as DeviceNavigator;
    if (!device.gpu || (device.deviceMemory ?? 8) < 4 || (device.hardwareConcurrency ?? 8) < 4) return 'constrained';
    try {
      return await device.gpu.requestAdapter() ? 'high' : 'constrained';
    } catch {
      return 'constrained';
    }
  })();
}
