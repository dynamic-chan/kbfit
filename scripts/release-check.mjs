// 출시 전 점검 실행기: `npm run release:check`
// 판정은 src/lib/release/checks.ts(순수 함수)가 한다. 이 파일은 읽기/출력만 한다.
// .ts 를 직접 import 하는 방식은 기존 `npm test`(node --test + .ts 확장자 import)와 같다(Node 의 타입 제거).
// 읽는 것: app.json, package.json, android/app/build.gradle(있으면), process.env.
// 읽지 않는 것: .env 파일, keystore, android/gradle.properties.
// 사용자 gradle.properties($GRADLE_USER_HOME 또는 ~/.gradle)는 열지만 KBFIT_UPLOAD_* 프로퍼티의 "이름이 있는지"만 뽑고,
// 값은 변수에 담지도 출력하지도 않는다(src/lib/release/signing.ts). 서명 비밀번호/키 파일 내용은 읽지 않는다.
// blocker 가 하나라도 통과하지 못하면 종료 코드 1.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasBlocker, runReleaseChecks } from '../src/lib/release/checks.ts';
import { mergeUploadPropertyNames, uploadPropertyNamesFromEnv, uploadPropertyNamesFromProperties } from '../src/lib/release/signing.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(name) {
  return JSON.parse(readFileSync(join(root, name), 'utf8'));
}

let appJson;
let packageJson;
try {
  appJson = readJson('app.json');
  packageJson = readJson('package.json');
} catch (e) {
  console.error(`app.json/package.json 을 읽지 못했다: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}

const gradlePath = join(root, 'android', 'app', 'build.gradle');
const buildGradleText = existsSync(gradlePath) ? readFileSync(gradlePath, 'utf8') : null;

// 업로드 키 Gradle 프로퍼티: 이름만 확인한다. Gradle 은 $GRADLE_USER_HOME 이 있으면 그 폴더, 없으면 ~/.gradle 의 gradle.properties 를 읽는다.
// 어느 쪽이 쓰일지는 빌드 셸의 환경에 달려 있어 둘 다 본다. -P 인자는 볼 수 없다.
const propertyFiles = [];
if (process.env.GRADLE_USER_HOME) propertyFiles.push(join(process.env.GRADLE_USER_HOME, 'gradle.properties'));
propertyFiles.push(join(homedir(), '.gradle', 'gradle.properties'));
const propertySources = [];
const fromFiles = [];
for (const file of propertyFiles) {
  if (!existsSync(file)) continue;
  try {
    fromFiles.push(uploadPropertyNamesFromProperties(readFileSync(file, 'utf8')));
    propertySources.push(file);
  } catch {
    // 읽을 수 없으면 없는 것으로 본다(이유/내용은 출력하지 않는다)
  }
}
const fromEnv = uploadPropertyNamesFromEnv(process.env);
if (fromEnv.length > 0) propertySources.push('환경 변수 ORG_GRADLE_PROJECT_*');
const uploadSigningProperties = { names: mergeUploadPropertyNames(...fromFiles, fromEnv), sources: propertySources };

const results = runReleaseChecks({ appJson, env: process.env, packageJson, buildGradleText, uploadSigningProperties });

function status(r) {
  if (r.ok) return 'PASS';
  return r.severity === 'blocker' ? 'BLOCKER' : 'WARNING';
}

const idWidth = Math.max(...results.map((r) => r.id.length));
console.log('KBFit 출시 전 점검');
console.log('');
console.log(`${'상태'.padEnd(9)}${'id'.padEnd(idWidth + 2)}`);
for (const r of results) {
  console.log(`${status(r).padEnd(9)}${r.id}`);
}
console.log('');
for (const r of results) {
  console.log(`[${status(r)}] ${r.id}`);
  console.log(`  내용: ${r.message}`);
  console.log(`  근거: ${r.evidence}`);
}

const blockers = results.filter((r) => !r.ok && r.severity === 'blocker').length;
const warnings = results.filter((r) => !r.ok && r.severity === 'warning').length;
console.log('');
console.log(`요약: blocker ${blockers}개, warning ${warnings}개, 통과 ${results.filter((r) => r.ok).length}개`);
console.log('참고: 환경 변수는 이 프로세스의 환경만 본다(.env 파일은 읽지 않는다). 빌드와 같은 값으로 점검하려면 셸에 설정하거나');
console.log('      `node --env-file=<파일> scripts/release-check.mjs` 로 직접 지정한다. 이 점검은 키 파일/Play 콘솔 상태를 확인하지 못한다.');

process.exit(hasBlocker(results) ? 1 : 0);
