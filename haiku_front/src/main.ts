import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { store, ActionTypes } from './store';
import axios from 'axios';
import { toCamelCase, toSnakeCase } from './utils/caseConverter';

// 本番ビルドではdeploy.ymlでVUE_APP_API_BASE_URLを空文字列("")に設定し、
// axiosのbaseURLを空にすることで、API呼び出しを常に「今表示しているページと
// 同じオリジン(CloudFrontのドメイン)」への相対パスにしている
// (CloudFront側で/api/*等をALBへ転送する構成のため)。
// ところが`||`は空文字列も偽として扱ってしまうため、本番ビルドでもここが
// 意図せずhttp://localhost:8000にフォールバックしてしまい、登録画面などで
// 本番サイト(https://xxxx.cloudfront.net)からlocalhost:8000へのクロスオリジン
// リクエストになってCORSエラーになっていた。
// 「環境変数が未設定(undefined)」の場合だけフォールバックするように変更する。
axios.defaults.baseURL = process.env.VUE_APP_API_BASE_URL !== undefined
  ? process.env.VUE_APP_API_BASE_URL
  : 'http://localhost:8000';

// フロント側はcamelCaseに統一する。バックエンド(snake_case)との変換は
// ここで一括して行うので、各画面のコードではsnake_caseを書かなくてよい。
// アバター画像のアップロードで使うFormDataはキー変換の対象外にする。
axios.interceptors.request.use((config) => {
  if (config.data && !(config.data instanceof FormData)) {
    config.data = toSnakeCase(config.data);
  }
  if (config.params) {
    config.params = toSnakeCase(config.params);
  }
  return config;
});

axios.interceptors.response.use(
  (response) => {
    response.data = toCamelCase(response.data);
    return response;
  },
  (error) => {
    if (error.response && error.response.data) {
      error.response.data = toCamelCase(error.response.data);
    }
    return Promise.reject(error);
  }
);

// リロード時にlocalStorageへ保存済みのJWTがあればログイン状態を復元する。
// jwt自体はstore初期化時にすでにlocalStorageから読み込み済みなので、ここでは
// FETCH_SESSIONでユーザID・フォロー一覧を取得するだけでよい
// （トークンが無効なら自動的にログアウト状態に戻る）。
if (store.state.jwt) {
  store.dispatch(ActionTypes.FETCH_SESSION);
  store.dispatch(ActionTypes.GOOD);
}

createApp(App).use(store).use(router).mount('#app');
