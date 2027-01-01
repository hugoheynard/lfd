/** Ce que l'écran « prêt » contrôle du téléphone. */
export interface DeviceChecks {
  /** Le navigateur promet-il de ne rien effacer ? `null` : il ne répond pas. */
  readonly persisted: boolean | null;
  readonly camera: 'granted' | 'denied' | 'prompt';
  /** `null` : le téléphone ne le dit pas (iPhone). */
  readonly battery: { readonly level: number; readonly charging: boolean } | null;
}

/** Demande aussi un stockage durable : chaque navigateur décide selon ses propres règles. */
export async function deviceChecks(): Promise<DeviceChecks> {
  const [persisted, camera, battery] = await Promise.all([
    persist().catch(() => null),
    cameraState().catch((): 'prompt' => 'prompt'),
    batteryState().catch(() => null),
  ]);
  return { persisted, camera, battery };
}

/** Pose la question au téléphone, puis rend la caméra : `false`, elle n'est pas donnée. */
export async function askCamera(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
    });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return true;
  } catch {
    return false;
  }
}

async function persist(): Promise<boolean | null> {
  return 'storage' in navigator && 'persist' in navigator.storage
    ? navigator.storage.persist()
    : null;
}

async function cameraState(): Promise<DeviceChecks['camera']> {
  return (await navigator.permissions.query({ name: 'camera' })).state;
}

/** `null` : le téléphone ne le dit pas (iPhone). */
export async function batteryState(): Promise<DeviceChecks['battery']> {
  const getBattery: unknown = Reflect.get(navigator, 'getBattery');
  if (typeof getBattery !== 'function') {
    return null;
  }
  const battery: unknown = await getBattery.call(navigator);
  const level: unknown = Reflect.get(Object(battery), 'level');
  const charging: unknown = Reflect.get(Object(battery), 'charging');
  return typeof level === 'number' ? { level, charging: charging === true } : null;
}
