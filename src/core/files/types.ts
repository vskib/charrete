/** Paths are relative to the app's private document directory, using "/". */
export interface FileStore {
  exists(path: string): boolean;
  read(path: string): Uint8Array;
  /** Creates parent folders. */
  write(path: string, bytes: Uint8Array): void;
  delete(path: string): void;
  move(from: string, to: string): void;
  /** File names directly inside `dir`; empty if the folder does not exist. */
  list(dir: string): string[];
  openRead(path: string): { size: number; read(offset: number, length: number): Uint8Array; close(): void };
  openWrite(path: string): { append(bytes: Uint8Array): void; close(): void };
}
