// 목표 용량 탐색 (순수 로직). 인코더는 주입받아 UI/네이티브와 분리한다.
// 화질을 먼저 낮추고(MIN_QUALITY까지), 그래도 안 되면 해상도를 줄인다.

export type Encoder = (scale: number, quality: number) => Promise<number>;

export type SearchOutcome = {
  scale: number;
  quality: number;
  bytes: number;
  /** 목표 용량 이하로 만들었는지 */
  hit: boolean;
};

export const MIN_QUALITY = 0.3;
export const SCALES = [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2, 0.15, 0.1, 0.05];
const QUALITY_STEPS = 7;

export async function searchTargetSize(
  encode: Encoder,
  targetBytes: number,
): Promise<SearchOutcome> {
  let last: SearchOutcome = { scale: 1, quality: MIN_QUALITY, bytes: Infinity, hit: false };

  for (const scale of SCALES) {
    const minBytes = await encode(scale, MIN_QUALITY);
    last = { scale, quality: MIN_QUALITY, bytes: minBytes, hit: false };
    if (minBytes > targetBytes) continue;

    const maxBytes = await encode(scale, 1);
    if (maxBytes <= targetBytes) return { scale, quality: 1, bytes: maxBytes, hit: true };

    let lo = MIN_QUALITY;
    let hi = 1;
    let best: SearchOutcome = { scale, quality: MIN_QUALITY, bytes: minBytes, hit: true };
    for (let i = 0; i < QUALITY_STEPS; i++) {
      const mid = (lo + hi) / 2;
      const bytes = await encode(scale, mid);
      if (bytes <= targetBytes) {
        best = { scale, quality: mid, bytes, hit: true };
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return best;
  }
  return last;
}
