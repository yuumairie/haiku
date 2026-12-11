<template>
  <div class="register-page">
    <label style="font-size: 24px; background: linear-gradient(transparent 50%, #a8eaff 50%)">
      アカウント情報を入力
    </label>
    <br />
    <br />
    <div class="info">
      <div>
        <label for="name">ユーザ名</label>
        <br />
        <input type="text" id="name" v-model="state.name" required />
      </div>
      <br />
      <div>
        <label for="address">アドレス</label>
        <br />
        <input type="email" id="address" v-model="state.email" />
      </div>
      <br />
      <div>
        <label for="password">パスワード</label>
        <br />
        <input type="password" id="password" v-model="state.password" />
      </div>
      <br />
      <div v-if="state.errorMessage" class="error-message">
        {{ state.errorMessage }}
      </div>
      <br v-if="state.errorMessage" />
      <div>
        <button @click="create()" :disabled="state.loading">アカウント作成</button>
      </div>
      <br />
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, reactive } from 'vue';
import { useStore, ActionTypes } from '../store';
import { useRouter } from '../router';
import axios from 'axios';
import { ApiError, extractErrorMessage } from '../utils/errorMessage';

// APIのフィールド名 -> 画面表示用ラベル
const fieldLabels: Record<string, string> = {
  email: 'アドレス',
  username: 'ユーザ名',
  password: 'パスワード',
};

export default defineComponent({
  setup() {
    const state = reactive({
      name: '',
      email: '',
      password: '',
      loading: false,
      errorMessage: '',
    });
    const store = useStore();
    const router = useRouter();

    //アカウント作成関数
    const create = async () => {
      state.errorMessage = '';

      //ユーザ名が未入力だと一覧画面で「匿名」表示になってしまうため、
      //送信前にチェックする
      if (!state.name.trim()) {
        state.errorMessage = 'ユーザ名: この項目は必須です。';
        return;
      }

      state.loading = true;
      const data = {
        email: state.email,
        password: state.password,
        username: state.name,
      };

      //アカウント作成
      try {
        await axios.post('/api/register/', data);
      } catch (err) {
        state.errorMessage = extractErrorMessage(err as ApiError, fieldLabels, '登録に失敗しました。');
        state.loading = false;
        return;
      }

      //jwt取得
      try {
        await store.dispatch(ActionTypes.LOGIN, data);
        //ホーム画面へ移動
        router.push('home');
      } catch {
        // 登録自体は成功しているので、その旨を伝える
        state.errorMessage =
          'アカウントは作成されましたが、ログインに失敗しました。ログイン画面から再度ログインしてください。';
      } finally {
        state.loading = false;
      }
    };
    return { state, create };
  },
});
</script>

<style scoped>
.register-page .info {
  border: black 2px dashed;
  /* 固定幅(400px)だと375px幅のスマホで横はみ出しが発生するため、
     max-widthに変更してコンテナ幅に収まるようにする */
  width: 100%;
  max-width: 400px;
  margin: auto;
  box-sizing: border-box;
}
.register-page {
  text-align: center;
  /* スマホ幅でも左右に余白ができるようにしておく */
  padding: 0 16px;
}
input {
  height: 1.5em;
  width: 17em;
  /* 17em(≒272px)が入らないほど狭い画面でもはみ出さないようにする */
  max-width: 100%;
}
.error-message {
  color: #d32f2f;
  background: #fdecea;
  border: 1px solid #d32f2f;
  border-radius: 4px;
  padding: 8px 12px;
  margin: 8px auto 0;
  /* 固定幅(360px)だと375px幅のスマホでギリギリ・それより狭い画面では
     はみ出すため、max-widthに変更してコンテナ幅に収まるようにする */
  width: 100%;
  max-width: 360px;
  white-space: pre-line;
  text-align: left;
  font-size: 14px;
}
</style>
