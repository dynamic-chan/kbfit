import type { KeyValueStore } from './keyValueStore.ts';

export type FileOps = {
  exists(name: string): boolean;
  read(name: string): Promise<string>;
  /** 파일을 만들고(있으면 덮어쓰고) 내용을 쓴다. */
  write(name: string, content: string): void;
  /** from을 to로 옮긴다. to가 있으면 덮어쓴다. */
  move(from: string, to: string): void;
  /** 없는 파일을 지워도 오류가 아니다. */
  remove(name: string): void;
};

const SAFE_KEY = /^[A-Za-z0-9._-]{1,80}$/;

export function assertSafeKey(key: string): void {
  if (!SAFE_KEY.test(key) || key.includes('..')) {
    throw new Error('Invalid storage key');
  }
}

/**
 * 파일 하나당 키 하나를 쓰는 KeyValueStore. 덮어쓰기가 "비우고 쓰기"가 되지 않게 한다:
 * 1) `<key>.json.tmp`에 전부 쓴다  2) 쓰기가 끝난 뒤에만 `<key>.json`으로 옮긴다(덮어쓰기).
 * 1)에서 실패/크래시하면 기존 `<key>.json`은 그대로다.
 * 네이티브 move(overwrite)는 "대상 삭제 -> 이름 변경" 순서라서 그 사이에 죽으면 대상이 없고 완성된 tmp만 남는다.
 * 그래서 get은 대상이 없을 때 tmp를 읽어 복구한다. remove는 tmp를 먼저 지운다(해제한 값이 되살아나지 않도록).
 */
export function createAtomicKeyValueStore(ops: FileOps): KeyValueStore {
  return {
    async get(key) {
      assertSafeKey(key);
      const name = `${key}.json`;
      if (ops.exists(name)) return await ops.read(name);
      const tmp = `${name}.tmp`;
      if (ops.exists(tmp)) return await ops.read(tmp);
      return null;
    },
    async set(key, value) {
      assertSafeKey(key);
      const name = `${key}.json`;
      const tmp = `${name}.tmp`;
      ops.write(tmp, value);
      ops.move(tmp, name);
    },
    async remove(key) {
      assertSafeKey(key);
      ops.remove(`${key}.json.tmp`);
      ops.remove(`${key}.json`);
    },
  };
}
