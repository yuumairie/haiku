import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import Login from '@/views/Login.vue';

const push = vi.fn();
const dispatch = vi.fn();

vi.mock('@/router', () => ({
  useRouter: () => ({
    push,
    currentRoute: { value: { params: {}, query: {} } },
  }),
}));

vi.mock('@/store', () => ({
  useStore: () => ({
    dispatch,
  }),
  ActionTypes: {
    LOGIN: 'LOGIN',
    FETCH_SESSION: 'FETCH_SESSION',
    GOOD: 'GOOD',
    FOLLOW_LIST: 'FOLLOW_LIST',
  },
}));

describe('Login.vue', () => {
  beforeEach(() => {
    push.mockClear();
    dispatch.mockReset();
  });

  it('ログインに成功するとホーム画面に遷移する(正常系)', async () => {
    dispatch.mockResolvedValue('dummy-token');
    const wrapper = mount(Login);

    await wrapper.find('#address').setValue('test@example.com');
    await wrapper.find('#password').setValue('password123');
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(push).toHaveBeenCalledWith('home');
  });

  it('バリデーションエラー(複数フィールド)はラベル付きで表示する(異常系)', async () => {
    dispatch.mockRejectedValue({
      response: {
        status: 400,
        data: { password: ['パスワードが正しくありません。'] },
      },
    });
    const wrapper = mount(Login);

    await wrapper.find('#address').setValue('test@example.com');
    await wrapper.find('#password').setValue('wrong-password');
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.error-message').text()).toBe('パスワード: パスワードが正しくありません。');
  });

  it('サーバーエラー等ハンドリングできない形式の場合、ログイン画面向けのフォールバック文言を表示する(異常系)', async () => {
    // 以前はRegisterUser.vueからのコピペの影響で、ログイン画面なのに
    // 「登録に失敗しました」というフォールバック文言が出てしまっていた
    // (buildErrorMessageが画面ごとに重複していたことが原因)。
    // 共通化したextractErrorMessageに、画面ごとに正しいfallbackを
    // 渡せていることを確認する回帰テスト。
    dispatch.mockRejectedValue({ response: { status: 500 } });
    const wrapper = mount(Login);

    await wrapper.find('#address').setValue('test@example.com');
    await wrapper.find('#password').setValue('password123');
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.error-message').text()).toBe('ログインに失敗しました。(エラーコード: 500)');
  });
});
