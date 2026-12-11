<template>
  <div v-if="state.message" class="global-toast" role="alert">
    <span class="global-toast-message">{{ state.message }}</span>
    <button class="global-toast-close" type="button" aria-label="閉じる" @click="clearError()">
      ×
    </button>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { globalErrorState, clearError } from '../composables/globalError';

// axiosの共通インターセプタ・Vueのグローバルエラーハンドラ・各画面の
// catch()など、アプリのどこからでもshowError()で呼び出せる共通のトースト表示。
// App.vueに1箇所だけ置く。
export default defineComponent({
  name: 'global-toast',
  setup() {
    return { state: globalErrorState, clearError };
  },
});
</script>

<style scoped>
.global-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 2000;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  max-width: calc(100% - 32px);
  padding: 12px 16px;
  background-color: #3b2621;
  color: #fdfaf0;
  border-radius: 6px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
}

.global-toast-close {
  flex-shrink: 0;
  background: none;
  border: none;
  color: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
}
</style>
