import { describe, expect, it } from 'vitest';
import {
  classifyApiError,
  extractErrorMessage,
  extractFieldError,
} from '@/utils/errorMessage';

describe('extractErrorMessage', () => {
  it('複数フィールドのエラーをラベル付きの複数行にまとめる(正常系)', () => {
    const err = {
      response: {
        status: 400,
        data: {
          email: ['メールアドレスの形式が正しくありません。'],
          password: ['このパスワードは一般的すぎます。'],
        },
      },
    };
    const message = extractErrorMessage(err, { email: 'アドレス', password: 'パスワード' });
    expect(message).toBe(
      'アドレス: メールアドレスの形式が正しくありません。\nパスワード: このパスワードは一般的すぎます。',
    );
  });

  it('fieldLabelsに無いキーはキー名をそのままラベルとして使う(異常系)', () => {
    const err = { response: { status: 400, data: { username: ['既に使われています。'] } } };
    expect(extractErrorMessage(err, {})).toBe('username: 既に使われています。');
  });

  it('値が配列でない場合も1件のメッセージとして扱う(異常系)', () => {
    const err = { response: { status: 400, data: { detail: '不正なリクエストです。' } } };
    expect(extractErrorMessage(err, { detail: '詳細' })).toBe('詳細: 不正なリクエストです。');
  });

  it('サーバーには届いたがdataがパースできない形式の場合、fallback+エラーコードを返す(異常系)', () => {
    const err = { response: { status: 500, data: undefined } };
    expect(extractErrorMessage(err, {}, 'ログインに失敗しました。')).toBe(
      'ログインに失敗しました。(エラーコード: 500)',
    );
  });

  it('fallback省略時は既定の文言を使う(異常系)', () => {
    const err = { response: { status: 500 } };
    expect(extractErrorMessage(err)).toBe('処理に失敗しました。(エラーコード: 500)');
  });

  it('サーバーに届かなかった場合は固定の通信エラーメッセージを返す(異常系)', () => {
    expect(extractErrorMessage({})).toBe(
      'サーバーに接続できませんでした。しばらくしてから再度お試しください。',
    );
  });
});

describe('extractFieldError', () => {
  it('指定フィールドのエラー配列の先頭要素をラベル無しで返す(正常系)', () => {
    const err = { response: { status: 400, data: { kigo: ['入力した季語が俳句の本文に含まれていません。'] } } };
    expect(extractFieldError(err, 'kigo', '更新に失敗しました。')).toBe(
      '入力した季語が俳句の本文に含まれていません。',
    );
  });

  it('指定フィールドが存在しない場合はfallbackを返す(異常系)', () => {
    const err = { response: { status: 400, data: { content: ['必須です。'] } } };
    expect(extractFieldError(err, 'kigo', '更新に失敗しました。')).toBe('更新に失敗しました。');
  });

  it('responseが無い場合はfallbackを返す(異常系)', () => {
    expect(extractFieldError({}, 'kigo', '更新に失敗しました。')).toBe('更新に失敗しました。');
  });
});

describe('classifyApiError', () => {
  it('responseが無い場合はnetworkに分類する(異常系)', () => {
    expect(classifyApiError({})).toBe('network');
  });

  it('401はauthに分類する(正常系)', () => {
    expect(classifyApiError({ response: { status: 401 } })).toBe('auth');
  });

  it('403はpermissionに分類する(正常系)', () => {
    expect(classifyApiError({ response: { status: 403 } })).toBe('permission');
  });

  it('400・422はvalidationに分類する(正常系)', () => {
    expect(classifyApiError({ response: { status: 400 } })).toBe('validation');
    expect(classifyApiError({ response: { status: 422 } })).toBe('validation');
  });

  it('429はrate_limitに分類する(正常系)', () => {
    expect(classifyApiError({ response: { status: 429 } })).toBe('rate_limit');
  });

  it('500番台はserverに分類する(正常系)', () => {
    expect(classifyApiError({ response: { status: 500 } })).toBe('server');
    expect(classifyApiError({ response: { status: 503 } })).toBe('server');
  });

  it('それ以外(404等)はunknownに分類する(異常系)', () => {
    expect(classifyApiError({ response: { status: 404 } })).toBe('unknown');
  });
});
