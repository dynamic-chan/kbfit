// 문자열 키-값 저장소 인터페이스. 실제 저장 방식(expo-file-system 등)을 뒤로 숨기고,
// 테스트에서는 메모리 구현을 주입한다. 값은 항상 문자열(JSON 직렬화는 호출자 책임).

export interface KeyValueStore {
  /** 없으면 null. 저장소 오류는 reject 한다(호출자가 "없음"으로 취급할지 정한다). */
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** 없는 키를 지워도 오류가 아니다. */
  remove(key: string): Promise<void>;
}

/** 테스트/임시용 메모리 구현. 프로세스가 끝나면 사라진다. */
export function createMemoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  /** 테스트에서 저장 내용을 직접 확인/조작하기 위한 접근자 */
  readonly data: Map<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    async get(key) {
      return data.has(key) ? (data.get(key) as string) : null;
    },
    async set(key, value) {
      data.set(key, value);
    },
    async remove(key) {
      data.delete(key);
    },
  };
}
