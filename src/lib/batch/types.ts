// 일괄 처리 데이터 타입 (docs/data.md 6절). 세션은 모두 메모리이고, 항목은 URI 문자열과 숫자만 든다(비트맵 없음).

/** 한 번에 처리할 수 있는 최대 장수 (확정: 20장) */
export const MAX_BATCH = 20;

export type ItemStatus =
  | 'queued'
  | 'processing'
  /** 목표 이하로 맞춤 */
  | 'hit'
  /** 원본이 이미 목표 이하라 그대로 둠. resultUri 는 sourceUri 와 같다(= 결과 파일이 따로 없다). */
  | 'unchanged'
  /** 가장 작게 만들었지만 목표를 못 맞춤 */
  | 'missed'
  | 'failed';

export type SaveStatus = 'notApplicable' | 'pending' | 'saving' | 'saved' | 'failed';

export type ErrorCode = 'decode' | 'io' | 'memory' | 'unknown';

export type BatchItem = {
  id: string;
  /** 사진 선택기가 준 URI. 런타임 전용: 저장하지 않고 로그에도 남기지 않는다. */
  sourceUri: string;
  originalBytes: number;
  width: number;
  height: number;
  status: ItemStatus;
  resultUri: string | null;
  resultBytes: number | null;
  resultWidth: number | null;
  resultHeight: number | null;
  errorCode: ErrorCode | null;
  saveStatus: SaveStatus;
};

export type BatchPhase = 'select' | 'configure' | 'processing' | 'summary';

/** 일괄 처리를 시작할 수 있게 한 자격 */
export type UsedEntitlement = 'premium' | 'trial';

/** 사진 선택기가 돌려주는 값 중 일괄 처리가 쓰는 필드(외부 값이므로 신뢰하지 않는다) */
export type PickedAsset = {
  uri?: unknown;
  width?: unknown;
  height?: unknown;
  fileSize?: unknown;
};
