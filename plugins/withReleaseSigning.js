// Expo config plugin: expo prebuild 가 만드는 android/app/build.gradle 에 릴리스 서명 설정을 연결한다.
// 변환 로직은 ./releaseSigning.js (순수 함수, 단위 테스트 있음). 여기서는 Expo mod 에 연결만 한다.
// app.json 의 plugins 에 "./plugins/withReleaseSigning" 항목을 추가해 사용한다.
// 키 파일/비밀번호는 저장소에 없다: Gradle 프로퍼티 KBFIT_UPLOAD_* 4개로 주입한다(docs/store/release-checklist.md 5번).
'use strict';

const { WarningAggregator, withAppBuildGradle } = require('expo/config-plugins');
const { applyReleaseSigning } = require('./releaseSigning');

const TAG = 'withReleaseSigning';

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      WarningAggregator.addWarningAndroid(
        TAG,
        `app/build.gradle 언어가 groovy 가 아니다(${String(cfg.modResults.language)}). 릴리스 서명 설정을 적용하지 않았다. release 는 debug 키로 서명될 수 있다.`,
      );
      return cfg;
    }
    const result = applyReleaseSigning(cfg.modResults.contents);
    for (const w of result.warnings) WarningAggregator.addWarningAndroid(TAG, w);
    cfg.modResults.contents = result.contents;
    return cfg;
  });

module.exports = withReleaseSigning;
