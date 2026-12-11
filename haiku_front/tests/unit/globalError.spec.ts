import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearError, globalErrorState, showError } from '@/composables/globalError';

describe('globalError', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearError();
  });

  afterEach(() => {
    clearError();
    vi.useRealTimers();
  });

  it('showErrorを呼ぶとメッセージがセットされる(正常系)', () => {
    showError('通信エラーが発生しました。');
    expect(globalErrorState.message).toBe('通信エラーが発生しました。');
  });

  it('一定時間後にメッセージが自動で消える(正常系)', () => {
    showError('セッションが切れました。');
    expect(globalErrorState.message).toBe('セッションが切れました。');

    vi.advanceTimersByTime(4999);
    expect(globalErrorState.message).toBe('セッションが切れました。');

    vi.advanceTimersByTime(1);
    expect(globalErrorState.message).toBe('');
  });

  it('表示中に再度showErrorを呼ぶと自動消去のタイマーがリセットされる(異常系)', () => {
    showError('1つ目のエラー');
    vi.advanceTimersByTime(4000);

    showError('2つ目のエラー');
    // 最初の呼び出しから5000ms経過していても、2回目の呼び出しから
    // まだ5000ms経っていなければ消えないはず
    vi.advanceTimersByTime(4000);
    expect(globalErrorState.message).toBe('2つ目のエラー');

    vi.advanceTimersByTime(1000);
    expect(globalErrorState.message).toBe('');
  });

  it('clearErrorを呼ぶと即座にメッセージが消え、タイマーも解除される(正常系)', () => {
    showError('何かのエラー');
    clearError();
    expect(globalErrorState.message).toBe('');

    // クリア後にタイマーが残っていて後から再度メッセージを消してしまわないこと
    showError('次のエラー');
    vi.advanceTimersByTime(100);
    expect(globalErrorState.message).toBe('次のエラー');
  });
});
