import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import GlobalToast from '@/components/GlobalToast.vue';
import { clearError, showError } from '@/composables/globalError';

describe('GlobalToast.vue', () => {
  beforeEach(() => {
    clearError();
  });

  afterEach(() => {
    clearError();
  });

  it('メッセージが無い間は何も表示しない(正常系)', () => {
    const wrapper = mount(GlobalToast);
    expect(wrapper.find('.global-toast').exists()).toBe(false);
  });

  it('showError()が呼ばれるとメッセージを表示する(正常系)', async () => {
    const wrapper = mount(GlobalToast);
    showError('サーバーエラーが発生しました。');
    await wrapper.vm.$nextTick();

    expect(wrapper.find('.global-toast').exists()).toBe(true);
    expect(wrapper.find('.global-toast-message').text()).toBe('サーバーエラーが発生しました。');
  });

  it('閉じるボタンを押すとメッセージが消える(正常系)', async () => {
    const wrapper = mount(GlobalToast);
    showError('権限がありません。');
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.global-toast').exists()).toBe(true);

    await wrapper.find('.global-toast-close').trigger('click');

    expect(wrapper.find('.global-toast').exists()).toBe(false);
  });
});
