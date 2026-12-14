import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { store, MutationTypes, ActionTypes } from './store';
import axios from 'axios';
import { toCamelCase, toSnakeCase } from './utils/caseConverter';
import { classifyApiError } from './utils/errorMessage';
import { showError } from './composables/globalError';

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

// ログイン・リフレッシュのエンドポイント自体は、「アクセストークン」を使う
// 認証の対象外。これらにAuthorizationヘッダーを付けてしまうと、
// (1)ログイン: 別アカウントで再ログインする際などに古い(無効な)トークンが
//    付いた状態になり得る
// (2)リフレッシュ: 呼ばれるのはまさに「アクセストークンが期限切れの時」
//    なので、ほぼ確実に無効なトークンが付くことになる
// のどちらも、DRF側の認証処理がAuthorizationヘッダーの時点で401を返して
// しまい、リクエストの中身(ログイン情報・リフレッシュトークン)を見る前に
// 弾かれてしまう。そのため、この2エンドポイントだけは常に除外する。
const AUTH_ENDPOINTS = ['/authen/jwt/create', '/authen/jwt/refresh'];
const isAuthEndpoint = (url: unknown): boolean =>
  typeof url === 'string' && AUTH_ENDPOINTS.some((path) => url.includes(path));

// フロント側はcamelCaseに統一する。バックエンド(snake_case)との変換は
// ここで一括して行うので、各画面のコードではsnake_case/Authorizationヘッダーを
// 書かなくてよい。
// アバター画像のアップロードで使うFormDataはキー変換の対象外にする。
//
// 以前は各画面・store側で「headers: { Authorization: \`JWT ${jwt}\` }」を
// 個別に組み立てていたため、
//  - 画面ごとにコピペしていて共通化されていない
//  - しかもGET(一覧・詳細取得)の多くでは付け忘れていた
// という2つの問題があった。後者は実害があり、例えば非公開(is_public=false)の
// 句は投稿者本人だけに見せる仕様(HaikuViewSet.get_queryset)なのに、
// 「我が句」一覧や句の詳細画面のGETリクエストにAuthorizationが付いて
// いなかったため、自分の非公開句が自分からも見えない(一覧に出ない/詳細が
// 404になる)不具合になっていた。
// ここでリクエスト共通処理としてAuthorizationを必ず付与するようにし、
// 画面側で個別に組み立てる必要をなくす(ログイン・リフレッシュ自体は上の
// isAuthEndpointで除外)。
axios.interceptors.request.use((config) => {
  if (config.data && !(config.data instanceof FormData)) {
    config.data = toSnakeCase(config.data);
  }
  if (config.params) {
    config.params = toSnakeCase(config.params);
  }
  if (store.state.jwt && config.headers && !isAuthEndpoint(config.url)) {
    config.headers.Authorization = `JWT ${store.state.jwt}`;
  }
  return config;
});

// 複数のリクエストがほぼ同時にアクセストークン切れ(401)になった場合でも、
// リフレッシュ要求が1回だけ飛ぶように、進行中のリフレッシュをここで共有する。
let refreshingPromise: Promise<string> | null = null;

axios.interceptors.response.use(
  (response) => {
    response.data = toCamelCase(response.data);
    return response;
  },
  async (error) => {
    if (error.response && error.response.data) {
      error.response.data = toCamelCase(error.response.data);
    }

    const config = error.config || {};
    const category = classifyApiError(error);

    // アクセストークン切れの可能性がある401は、リフレッシュトークンで新しい
    // アクセストークンを取得し、元のリクエストを1回だけ自動で再試行する。
    // (config._retriedAfterRefreshで、再試行後のリクエストを二重に
    //  リフレッシュ対象にしないようにしている)
    if (category === 'auth' && !isAuthEndpoint(config.url) && !config._retriedAfterRefresh) {
      if (!store.state.refreshToken) {
        // リフレッシュトークンが無い(そもそも未ログイン等)場合は、
        // 従来通り即座にログアウト扱いにする。
        store.commit(MutationTypes.LOGOUT);
        showError('セッションが切れました。再度ログインしてください。');
        throw error;
      }

      if (!refreshingPromise) {
        refreshingPromise = store.dispatch(ActionTypes.REFRESH_TOKEN).finally(() => {
          refreshingPromise = null;
        });
      }

      // リフレッシュそのものの失敗と、リフレッシュ成功後の再試行(axios(config))の
      // 失敗を混同しないよう、tryで囲むのは「リフレッシュのawait」だけにする。
      // 再試行の失敗はこのtryの外に出た後の話なので、このasync関数の外
      // (=呼び出し元のcatch())へそのまま伝播する。
      let newAccessToken: string;
      try {
        newAccessToken = await refreshingPromise;
      } catch (refreshErr) {
        // リフレッシュトークン自体が無効・期限切れ。今度こそ自力では
        // 回復できないため、ログアウトしてログイン画面へ案内する。
        store.commit(MutationTypes.LOGOUT);
        showError('セッションの有効期限が切れました。再度ログインしてください。');
        router.push('login');
        throw refreshErr;
      }

      config._retriedAfterRefresh = true;
      if (config.headers) {
        config.headers.Authorization = `JWT ${newAccessToken}`;
      }
      return axios(config);
    }

    // APIエラーの共通処理。
    // 400/422(バリデーションエラー)は、どのフィールドのエラーかを画面ごとに
    // 表示したい(例: Login.vue/RegisterUser.vue/Edit.vue等)ため、ここでは
    // 何もせず各画面のcatch()に処理を委ねる。
    // それ以外(通信エラー・認証切れ・権限不足・サーバーエラー等)は、
    // 今までPost.vue/Detail.vue/Comment.vue等の多くの画面でconsole.error()
    // するだけでユーザーには何も伝わっていなかったため、ここで共通の
    // トーストを必ず表示するようにする。
    switch (category) {
      case 'network':
        showError('通信エラーが発生しました。ネットワーク環境をご確認ください。');
        break;
      case 'auth':
        // ここに来るのは、ログイン・リフレッシュのエンドポイント自体の401
        // (各画面の表示に委ねるため何もしない)か、リフレッシュして再試行
        // した後もなお401だった場合(まれ)。後者はここで知らせておく。
        if (!isAuthEndpoint(config.url)) {
          store.commit(MutationTypes.LOGOUT);
          showError('セッションが切れました。再度ログインしてください。');
        }
        break;
      case 'permission':
        showError('この操作を行う権限がありません。');
        break;
      case 'rate_limit': {
        // サーバー側(views.CritiqueView等)が利用回数の上限超過時に
        // 返すdetailには、具体的な上限回数等を含む分かりやすい文言が
        // 入っているため、そのまま表示する。無い場合だけ汎用文言にする。
        const detail = error.response?.data?.detail;
        showError(
          typeof detail === 'string'
            ? detail
            : '利用回数の上限に達しました。しばらくしてから再度お試しください。'
        );
        break;
      }
      case 'validation':
        // 各画面のcatch()に委ねる(ここでは何もしない)
        break;
      case 'server':
      case 'unknown':
      default:
        showError('サーバーエラーが発生しました。時間をおいて再度お試しください。');
        break;
    }

    throw error;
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

const app = createApp(App);

// コンポーネントのレンダリング・ライフサイクルフック内で起きた未捕捉の
// 例外を拾うための、アプリ全体の最後の砦。個別の画面でtry/catchし忘れた
// バグがあっても、ユーザーには真っ白な画面ではなく共通のエラー表示が
// 出るようにする。
app.config.errorHandler = (err, instance, info) => {
  console.error(err, info);
  showError('予期しないエラーが発生しました。画面を更新してください。');
};

// axiosのエラーはほぼ全て各画面で.catch()されているため通常は発火しないが、
// 将来.catch()を書き忘れた場合の保険として、未処理のPromise rejectionも
// 同じ共通エラー表示に流しておく。
window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason);
  showError('予期しないエラーが発生しました。画面を更新してください。');
});

app.use(store).use(router).mount('#app');
