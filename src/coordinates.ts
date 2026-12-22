/** Rounds to two decimals, about 1 km, so the exact position never leaves the device. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 端末位置の上限。 Oldest position the device may answer with from its cache when entering. */
export const LOCATION_MAX_AGE_MS = 60_000;
/**
 * A position older than this is not used. It is wider than the requested age so that a device whose clock is a
 * little off keeps its fix.
 */
export const LOCATION_STALE_MS = 5 * 60_000;
/** Limit for the permission question and the fix together. */
export const LOCATION_TIMEOUT_MS = 8000;

/** The part of `expo-location` that reading a position needs. */
export interface LocationSource<Accuracy> {
  requestForegroundPermissionsAsync(): Promise<{ granted: boolean }>;
  getCurrentPositionAsync(options: { accuracy: Accuracy; maximumAge: number }): Promise<{ timestamp: number; coords: { latitude: number; longitude: number } }>;
}

/**
 * The device's present position, rounded, or null when permission is denied, there is no fresh position or it takes
 * too long; the server then uses the IP region.
 */
export async function freshCoordinates<Accuracy>(source: LocationSource<Accuracy>, accuracy: Accuracy, timeoutMs = LOCATION_TIMEOUT_MS): Promise<{ latitude: number; longitude: number } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // 권한 질문에 답이 없으면 입장이 막히므로 전체 과정에 시간 제한을 둔다.
    const position = await Promise.race([
      (async () => {
        const permission = await source.requestForegroundPermissionsAsync();
        // 웹의 expo-location은 기본으로 아무리 오래된 캐시 위치도 받으므로 나이 제한을 직접 넘긴다.
        return permission.granted ? source.getCurrentPositionAsync({ accuracy, maximumAge: LOCATION_MAX_AGE_MS }) : null;
      })(),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    // iOS와 Android는 나이 제한 옵션을 받지 않으므로 받은 위치의 시각도 확인한다.
    if (!position || Date.now() - position.timestamp > LOCATION_STALE_MS) return null;
    const { latitude, longitude } = position.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude: roundCoordinate(latitude), longitude: roundCoordinate(longitude) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
