import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  mergeUploadPropertyNames,
  missingUploadPropertyNames,
  UPLOAD_PROPERTY_NAMES,
  uploadPropertyNamesFromEnv,
  uploadPropertyNamesFromProperties,
} from './signing.ts';

const require = createRequire(import.meta.url);

test('이름 목록이 plugins/releaseSigning.js 와 같다(두 곳이 어긋나면 점검이 거짓 결과를 낸다)', () => {
  const plugin = require('../../../plugins/releaseSigning.js') as { UPLOAD_PROPERTY_NAMES: string[] };
  assert.deepEqual([...UPLOAD_PROPERTY_NAMES], [...plugin.UPLOAD_PROPERTY_NAMES]);
});

test('gradle.properties 텍스트: 이름만 찾고 값은 반환하지 않는다', () => {
  const text = [
    '# comment',
    'org.gradle.jvmargs=-Xmx4g',
    'KBFIT_UPLOAD_STORE_FILE=D:\\keys\\kbfit.jks',
    'KBFIT_UPLOAD_STORE_PASSWORD = not-a-real-secret',
    '  KBFIT_UPLOAD_KEY_ALIAS: upload',
    '#KBFIT_UPLOAD_KEY_PASSWORD=commented',
    '',
  ].join('\r\n');
  const names = uploadPropertyNamesFromProperties(text);
  assert.deepEqual(names, ['KBFIT_UPLOAD_STORE_FILE', 'KBFIT_UPLOAD_STORE_PASSWORD', 'KBFIT_UPLOAD_KEY_ALIAS']);
  assert.equal(JSON.stringify(names).includes('not-a-real-secret'), false);
});

test('gradle.properties: 빈 값, 다른 이름, 접두어만 같은 이름은 세지 않는다', () => {
  assert.deepEqual(uploadPropertyNamesFromProperties('KBFIT_UPLOAD_STORE_FILE=\nKBFIT_UPLOAD_KEY_ALIAS=   \n'), []);
  assert.deepEqual(uploadPropertyNamesFromProperties('KBFIT_UPLOAD_STORE_FILE_X=a\nXKBFIT_UPLOAD_STORE_FILE=a\n'), []);
  assert.deepEqual(uploadPropertyNamesFromProperties(''), []);
});

test('환경 변수: ORG_GRADLE_PROJECT_ 접두어만 Gradle 프로퍼티가 된다', () => {
  const env = {
    ORG_GRADLE_PROJECT_KBFIT_UPLOAD_STORE_FILE: 'x',
    ORG_GRADLE_PROJECT_KBFIT_UPLOAD_KEY_ALIAS: '  ',
    KBFIT_UPLOAD_STORE_PASSWORD: 'plain-env-is-not-read-by-gradle',
    ORG_GRADLE_PROJECT_KBFIT_UPLOAD_KEY_PASSWORD: undefined,
  };
  assert.deepEqual(uploadPropertyNamesFromEnv(env), ['KBFIT_UPLOAD_STORE_FILE']);
});

test('합치기와 누락 계산은 순서가 고정이고 중복이 없다', () => {
  const merged = mergeUploadPropertyNames(['KBFIT_UPLOAD_KEY_ALIAS'], ['KBFIT_UPLOAD_STORE_FILE', 'KBFIT_UPLOAD_KEY_ALIAS'], ['UNKNOWN']);
  assert.deepEqual(merged, ['KBFIT_UPLOAD_STORE_FILE', 'KBFIT_UPLOAD_KEY_ALIAS']);
  assert.deepEqual(missingUploadPropertyNames(merged), ['KBFIT_UPLOAD_STORE_PASSWORD', 'KBFIT_UPLOAD_KEY_PASSWORD']);
  assert.deepEqual(missingUploadPropertyNames([...UPLOAD_PROPERTY_NAMES]), []);
});
