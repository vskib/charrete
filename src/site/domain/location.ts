export type Fix = { lat: number; lng: number; heading: number | null };

export interface LocationPort {
  granted(): Promise<boolean>;
  request(): Promise<boolean>;
  current(): Promise<Fix | null>;
}

/** Where the user is, or null. Never blocks or fails an entry. */
export async function captureFix(port: LocationPort, timeoutMs = 10_000): Promise<Fix | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await port.granted()) && !(await port.request())) return null;
    const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)));
    return await Promise.race([port.current(), timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
