/** Private windows and full disks have no storage: then nothing is kept */
export function attempt<T>(use: () => T): T | undefined {
  try {
    return use();
  } catch {
    return undefined;
  }
}
