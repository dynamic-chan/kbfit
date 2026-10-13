// expo-file-system 기반 KeyValueStore. 새 네이티브 모듈 없이 앱 전용 폴더(Paths.document 하위)에
// 키마다 파일 하나를 둔다. Paths.document 는 시스템이 저장 공간 부족 시 지우지 않는 위치다
// (Paths.cache 는 지울 수 있어 프리미엄 캐시에 부적합).
// 이 파일은 네이티브 모듈을 쓰므로 node 단위 테스트 대상이 아니다. 원자적 쓰기 로직은 atomicKv.ts(FileOps 주입)에서 테스트한다.
import { Directory, File, Paths } from 'expo-file-system';
import { createAtomicKeyValueStore, type FileOps } from './atomicKv.ts';
import type { KeyValueStore } from './keyValueStore.ts';

export function createFileStore(dirName = 'kbfit-kv'): KeyValueStore {
  const dir = () => new Directory(Paths.document, dirName);
  const file = (name: string) => new File(dir(), name);

  const ops: FileOps = {
    exists: (name) => file(name).exists,
    read: (name) => file(name).text(),
    write: (name, content) => {
      dir().create({ intermediates: true, idempotent: true });
      const f = file(name);
      f.create({ overwrite: true });
      f.write(content);
    },
    // File.moveSync(destination: File, { overwrite }) — 대상이 있으면 지우고 이름을 바꾼다(같은 폴더라 rename).
    move: (from, to) => {
      file(from).moveSync(file(to), { overwrite: true });
    },
    remove: (name) => {
      const f = file(name);
      if (f.exists) f.delete();
    },
  };
  return createAtomicKeyValueStore(ops);
}
