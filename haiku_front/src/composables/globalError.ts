import { reactive, readonly } from 'vue';

// アプリ全体のどこからでも呼び出せる、共通のエラー通知(トースト)用の状態。
//
// 以前は画面ごとに個別の errorMessage state とそれを表示するテンプレートを
// 持っていて、しかもPost.vue/Detail.vue/Comment.vue等の多くの画面では
// catch((err) => console.error(err)) だけでユーザーには何も表示されていなかった。
// axiosの共通インターセプタやVueのグローバルエラーハンドラから、どこからでも
// showError()を呼ぶだけで一貫した見た目のトーストを表示できるようにする。

const AUTO_DISMISS_MS = 5000;

interface GlobalErrorState {
  message: string;
}

const state = reactive<GlobalErrorState>({ message: '' });
let timer: ReturnType<typeof setTimeout> | undefined;

export const showError = (message: string): void => {
  if (timer) {
    clearTimeout(timer);
  }
  state.message = message;
  timer = setTimeout(() => {
    state.message = '';
    timer = undefined;
  }, AUTO_DISMISS_MS);
};

export const clearError = (): void => {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  state.message = '';
};

// コンポーネント側はこのreadonlyな状態だけを参照し、更新は必ず
// showError()/clearError()経由で行う(直接state.messageを書き換えさせない)。
export const globalErrorState = readonly(state);
