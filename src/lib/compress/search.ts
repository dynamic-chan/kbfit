// 목표 용량 탐색 (순수 로직). 인코더는 주입받아 UI/네이티브와 분리한다.
// 화질을 먼저 낮추고(MIN_QUALITY까지), 그래도 안 되면 해상도를 줄인다.
// 해상도는 "용량 ∝ 픽셀 수" 추정으로 한 번에 점프한다 (렌더링이 가장 비싸므로 해상도 후보를 최소화).

export type Encoder = (scale: number, quality: number) => Promise<number>;

export type SearchOutcome = {
  scale: number;
  quality: number;
  bytes: number;
  /** 목표 용량 이하로 만들었는지 */
  hit: boolean;
  /** 인코더 호출 횟수 (성능 측정용) */
  encodes: number;
};

export const MIN_QUALITY = 0.3;
export const MIN_SCALE = 0.05;
const QUALITY_STEPS = 7;
const SHRINK_ITERATIONS = 6;
const GROW_ITERATIONS = 4;
// 추정 오차를 감안한 여유. 너무 크면 해상도를 낭비하고, 너무 작으면 반복이 늘어난다.
const SAFETY = 0.97;
// 최소 화질에서도 이 비율보다 많이 남으면 해상도를 키워 본다.
const GROW_BELOW = 0.85;

const estimateScale = (scale: number, bytes: number, target: number) =>
  scale * Math.sqrt(target / bytes) * SAFETY;

export async function searchTargetSize(
  encode: Encoder,
  targetBytes: number,
): Promise<SearchOutcome> {
  let encodes = 0;
  const run = async (scale: number, quality: number) => {
    encodes++;
    return encode(scale, quality);
  };

  // 1) 최소 화질로 들어갈 수 있는 해상도를 찾는다.
  let scale = 1;
  let minBytes = await run(scale, MIN_QUALITY);
  for (let i = 0; i < SHRINK_ITERATIONS && minBytes > targetBytes; i++) {
    if (scale <= MIN_SCALE) break;
    scale = Math.max(MIN_SCALE, estimateScale(scale, minBytes, targetBytes));
    minBytes = await run(scale, MIN_QUALITY);
  }
  // 추정이 수렴하지 못했더라도(고정 오버헤드 등) 최소 해상도에서 되는지는 반드시 확인한다.
  if (minBytes > targetBytes && scale > MIN_SCALE) {
    scale = MIN_SCALE;
    minBytes = await run(scale, MIN_QUALITY);
  }
  if (minBytes > targetBytes) {
    return { scale, quality: MIN_QUALITY, bytes: minBytes, hit: false, encodes };
  }

  // 2) 추정이 과했다면(목표보다 많이 작음) 해상도를 다시 키운다.
  for (let i = 0; i < GROW_ITERATIONS && scale < 1 && minBytes < targetBytes * GROW_BELOW; i++) {
    const next = Math.min(1, estimateScale(scale, minBytes, targetBytes));
    if (next <= scale * 1.02) break;
    const bytes = await run(next, MIN_QUALITY);
    if (bytes > targetBytes) break;
    scale = next;
    minBytes = bytes;
  }

  // 3) 해당 해상도에서 목표를 넘지 않는 가장 높은 화질을 이진탐색한다.
  const maxBytes = await run(scale, 1);
  if (maxBytes <= targetBytes) return { scale, quality: 1, bytes: maxBytes, hit: true, encodes };

  let lo = MIN_QUALITY;
  let hi = 1;
  let best: SearchOutcome = { scale, quality: MIN_QUALITY, bytes: minBytes, hit: true, encodes };
  for (let i = 0; i < QUALITY_STEPS; i++) {
    const mid = (lo + hi) / 2;
    const bytes = await run(scale, mid);
    if (bytes <= targetBytes) {
      best = { scale, quality: mid, bytes, hit: true, encodes };
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { ...best, encodes };
}
