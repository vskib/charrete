import { Directory, File, Paths } from 'expo-file-system';
import type { FileStore } from './types';

const file = (path: string) => new File(Paths.document, path);

function prepare(path: string): File {
  const target = file(path);
  target.parentDirectory.create({ intermediates: true, idempotent: true });
  return target;
}

export const expoFiles: FileStore = {
  exists: (path) => file(path).exists,
  read: (path) => file(path).bytesSync(),
  write(path, bytes) {
    const target = prepare(path);
    target.create({ overwrite: true });
    target.writeSync(bytes);
  },
  delete(path) {
    const target = file(path);
    if (target.exists) target.delete();
  },
  move(from, to) {
    prepare(to);
    file(from).moveSync(file(to));
  },
  list(dir) {
    const folder = new Directory(Paths.document, dir);
    return folder.exists ? folder.list().filter((e) => e instanceof File).map((e) => e.name) : [];
  },
  openRead(path) {
    const handle = file(path).open();
    return {
      size: handle.size ?? 0,
      read(offset, length) {
        handle.offset = offset;
        return handle.readBytesSync(length);
      },
      close: () => handle.close(),
    };
  },
  openWrite(path) {
    const target = prepare(path);
    target.create({ overwrite: true });
    const handle = target.open();
    return { append: (bytes) => handle.writeBytesSync(bytes), close: () => handle.close() };
  },
};
