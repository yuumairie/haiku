// APIエラーを人が読めるメッセージに変換するための共通ユーティリティ。
//
// 以前はLogin.vue / RegisterUser.vueにほぼ同じ内容の変換処理(buildErrorMessage)が
// コピペされており、しかもLogin.vue側はRegisterUser.vueからのコピペ跡で
// フォールバックメッセージが「登録に失敗しました」のままになっている
// （ログイン画面なのに表示がおかしい）というバグを生んでいた。
// ここに1箇所にまとめることで、こうした画面間のコピペずれを防ぐ。

// axiosのエラーから必要な部分だけを取り出すための最小限の型。
// (anyを避けつつ、この関数が実際に使っているresponse.status/response.dataだけを表現する)
export interface ApiErrorResponse {
  status: number;
  data?: Record<string, unknown>;
}

export interface ApiError {
  response?: ApiErrorResponse;
}

export type FieldLabels = Record<string, string>;

const toMessages = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((v) => String(v));
  }
  if (value === undefined || value === null) {
    return [];
  }
  return [String(value)];
};

/**
 * DRFのバリデーションエラー({フィールド名: [メッセージ, ...]}形式)を、
 * 複数フィールド分まとめて「ラベル: メッセージ」の複数行にした、
 * 人が読める文字列に変換する。ログイン・新規登録・プロフィール編集など、
 * 複数のフィールドのエラーをまとめて1つのエラー欄に表示したい画面向け。
 *
 * - fieldLabelsに無いキーは、キー名をそのままラベルとして使う。
 * - fallbackは「サーバーには届いたが、どのフィールドのエラーかうまく
 *   読み取れなかった場合」に使う文言。呼び出し元の操作名に応じて
 *   「ログインに失敗しました。」のように渡す(画面ごとに意味のある
 *   文言を渡すのは呼び出し側の責任にしている。でないと全画面で
 *   同じ汎用文言になってしまうため)。
 * - サーバーに届かなかった場合(ネットワークエラー等)は固定の文言を返す。
 */
export const extractErrorMessage = (
  err: ApiError,
  fieldLabels: FieldLabels = {},
  fallback = '処理に失敗しました。',
): string => {
  const response = err?.response;
  const data = response?.data;

  if (data && typeof data === 'object') {
    const lines: string[] = [];
    Object.keys(data).forEach((key) => {
      const label = fieldLabels[key] ?? key;
      toMessages(data[key]).forEach((text) => {
        lines.push(label ? `${label}: ${text}` : text);
      });
    });
    if (lines.length > 0) {
      return lines.join('\n');
    }
  }

  // サーバーには届いたがハンドリングできない形式のエラー
  if (response) {
    return `${fallback}(エラーコード: ${response.status})`;
  }

  // サーバーに届かなかった場合（通信エラー・サーバー停止など）
  return 'サーバーに接続できませんでした。しばらくしてから再度お試しください。';
};

/**
 * 特定の1フィールドのバリデーションエラーだけを取り出す。
 * (例: 季語入力欄のすぐ下にその項目のエラーだけを表示する場合など、
 *  表示場所自体がどのフィールドのエラーか示しているため、
 *  extractErrorMessageと違いラベルは付けずメッセージだけを返す)
 */
export const extractFieldError = (err: ApiError, field: string, fallback: string): string => {
  const data = err?.response?.data;
  const value = data && typeof data === 'object' ? data[field] : undefined;
  const messages = toMessages(value);
  return messages.length > 0 ? messages[0] : fallback;
};

export type ApiErrorCategory =
  | 'network'
  | 'auth'
  | 'permission'
  | 'validation'
  | 'rate_limit'
  | 'server'
  | 'unknown';

/**
 * axiosの共通レスポンスインターセプタで使う、エラーの大まかな分類。
 * - network: サーバーに届かなかった(オフライン・タイムアウト等)
 * - auth: 401。認証切れ・無効なトークン
 * - permission: 403。権限不足
 * - validation: 400/422。入力内容の不備で、どのフィールドのエラーかを
 *   画面ごとに表示したいため、共通トーストでは出さず各画面のcatch()に委ねる
 * - rate_limit: 429。利用回数の上限に達した場合(例: /api/critique/の
 *   1日あたりの上限)。サーバーが返すdetailの文言をそのまま見せたいため
 *   他のエラーと区別する
 * - server: 500番台。こちら側(サーバー)の不具合
 * - unknown: 上記以外(404など)。ひとまずserverと同様の共通エラー扱いにする
 */
export const classifyApiError = (err: ApiError): ApiErrorCategory => {
  const status = err?.response?.status;
  if (status === undefined) {
    return 'network';
  }
  if (status === 401) {
    return 'auth';
  }
  if (status === 403) {
    return 'permission';
  }
  if (status === 400 || status === 422) {
    return 'validation';
  }
  if (status === 429) {
    return 'rate_limit';
  }
  if (status >= 500) {
    return 'server';
  }
  return 'unknown';
};
