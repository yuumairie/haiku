import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import axios from 'axios';
import Detail from '@/views/Detail.vue';

vi.mock('@/router', () => ({
  useRouter: () => ({
    push: vi.fn(),
    currentRoute: {
      value: { params: { id: '5' }, query: { from: 'home' }, fullPath: '/detail/5' },
    },
  }),
}));

vi.mock('@/store', () => ({
  ActionTypes: { FOLLOW_LIST: 'FOLLOW_LIST' },
  useStore: () => ({
    getters: {
      getToken: 'dummy-token',
      getUserId: 1,
      getFollowList: [],
    },
    dispatch: vi.fn(),
  }),
}));

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockedAxios = axios as unknown as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
};

// getUserId(store mock)が1なので、userPost.id: 1は「自分の句」を表す
const baseHaiku = {
  id: 5,
  content: '古池や蛙飛び込む水の音',
  userPost: { id: 1, username: '自分', avatar: null },
  kigo: null,
  season: null,
  isPublic: true,
};

// 自分以外(id: 2)が投稿した句。添削依頼ボタンの表示制御の確認に使う
const othersHaiku = {
  ...baseHaiku,
  userPost: { id: 2, username: 'ばしょう', avatar: null },
};

describe('Detail.vue 添削依頼', () => {
  beforeEach(() => {
    mockedAxios.get.mockReset();
    mockedAxios.post.mockReset();
    // マウント時に走る「句本体の取得」「コメント一覧の取得」の両方に
    // 対応できるよう、呼び出し先(URL)に応じて返す内容を切り替える
    mockedAxios.get.mockImplementation((url: string) => {
      if (url === '/api/comments/') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: baseHaiku });
    });
  });

  it('ボタン押下で添削を依頼し、結果を表示する(正常系)', async () => {
    mockedAxios.post.mockResolvedValue({
      data: { critique: '添削後の句: 古池や蛙飛び込む水の音\n講評: 季語「蛙」が春を表しています。' },
    });

    const wrapper = mount(Detail);
    await flushPromises();

    expect(wrapper.find('.critique-result').exists()).toBe(false);

    await wrapper.find('.critique-button').trigger('click');
    await flushPromises();

    // 句の内容(content)はサーバー側(DB)を見るため、bodyは送らない
    expect(mockedAxios.post).toHaveBeenCalledWith('/api/haikus/5/critique/');
    expect(wrapper.find('.critique-result').text()).toContain(
      '添削後の句: 古池や蛙飛び込む水の音'
    );
  });

  it('既に添削済みの句は、マウント時点で保存済みの結果を表示し、ボタンは出さない(正常系)', async () => {
    mockedAxios.get.mockImplementation((url: string) => {
      if (url === '/api/comments/') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({
        data: { ...baseHaiku, aiCritique: '保存済みの添削結果です。' },
      });
    });

    const wrapper = mount(Detail);
    await flushPromises();

    expect(wrapper.find('.critique-button').exists()).toBe(false);
    expect(wrapper.find('.critique-result').text()).toContain('保存済みの添削結果です。');
    // 保存済みの結果をそのまま表示するだけで、APIは一切呼ばない
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('他人の句でも、既に添削済みなら結果は誰でも見られる(正常系)', async () => {
    mockedAxios.get.mockImplementation((url: string) => {
      if (url === '/api/comments/') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({
        data: { ...othersHaiku, aiCritique: '他人の句への保存済みの添削結果です。' },
      });
    });

    const wrapper = mount(Detail);
    await flushPromises();

    expect(wrapper.find('.critique-result').text()).toContain(
      '他人の句への保存済みの添削結果です。'
    );
    // 添削依頼ボタンは(自分の句ではないので)表示されない
    expect(wrapper.find('.critique-button').exists()).toBe(false);
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('他人の未添削の句では、添削依頼ボタン自体が表示されない(異常系/境界値)', async () => {
    mockedAxios.get.mockImplementation((url: string) => {
      if (url === '/api/comments/') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: othersHaiku });
    });

    const wrapper = mount(Detail);
    await flushPromises();

    // 添削依頼(/api/haikus/{id}/critique/)はサーバー側でも投稿者本人のみに
    // 制限しているため、画面側でも他人の句では未添削時にボタンごと出さない
    expect(wrapper.find('.critique-button').exists()).toBe(false);
    expect(wrapper.find('.critique-result').exists()).toBe(false);
  });

  it('添削の依頼に失敗した場合、結果欄は表示されない(異常系)', async () => {
    mockedAxios.post.mockRejectedValue({ response: { status: 502, data: {} } });

    const wrapper = mount(Detail);
    await flushPromises();

    await wrapper.find('.critique-button').trigger('click');
    await flushPromises();

    // ユーザーへの通知は共通のaxiosインターセプタ(main.ts)側の責務であり、
    // このテストではaxios自体をモックしているため発火しない。
    // ここではDetail.vue側が結果欄を表示せず、ボタンが再び押せる
    // 状態(ローディング解除)に戻ることだけを確認する。
    expect(wrapper.find('.critique-result').exists()).toBe(false);
    expect(wrapper.find('.critique-button').attributes('disabled')).toBeUndefined();
  });
});
