import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import axios from 'axios';
import MyProfile from '@/views/MyProfile.vue';

vi.mock('@/store', () => ({
  useStore: () => ({
    getters: { getToken: 'dummy-token', getUserId: 1 },
  }),
}));

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockedAxios = axios as unknown as {
  get: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
};

describe('MyProfile.vue', () => {
  beforeEach(() => {
    mockedAxios.get.mockReset();
    mockedAxios.patch.mockReset();
    // マウント時に走るgetMe()/getProfile()用のデフォルト応答
    mockedAxios.get.mockImplementation((url: string) => {
      if (url === '/api/me/') {
        return Promise.resolve({ data: { username: 'テストユーザー' } });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it('保存に成功すると成功メッセージを表示する(正常系)', async () => {
    mockedAxios.patch.mockResolvedValue({});
    const wrapper = mount(MyProfile);
    await flushPromises();

    await wrapper.find('.save-button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.form-message.success').text()).toBe('保存しました。');
  });

  it('保存に失敗した場合、共通ユーティリティでラベル付きのエラーメッセージを表示する(異常系)', async () => {
    mockedAxios.patch.mockRejectedValue({
      response: { status: 400, data: { username: ['この表示名は既に使われています。'] } },
    });
    const wrapper = mount(MyProfile);
    await flushPromises();

    await wrapper.find('.save-button').trigger('click');
    await flushPromises();

    expect(wrapper.find('.form-message.error').text()).toBe(
      '表示名: この表示名は既に使われています。',
    );
  });
});
