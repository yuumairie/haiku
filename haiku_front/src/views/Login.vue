<template>
  <div class="login-page">
    <label style="font-size: 24px; background: linear-gradient(transparent 50%, #a8eaff 50%)">
      ログイン
    </label>
    <br /><br />
    <div class="info">
      <div class="email">
        <label for="address">アドレス</label>
        <br />
        <input type="email" id="address" v-model="state.email" />
      </div>
      <br />
      <div class="password">
        <label for="password">パスワード</label>
        <br />
        <input type="password" id="password" v-model="state.password" />
      </div>
      <br />
      <div class="error-message" v-for="errorMessage in state.errorMessageList" :key="errorMessage">
        {{ errorMessage }}
      </div>
      <br />
      <div>
        <button @click="login()">ログイン</button>
      </div>
      <br />
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, reactive } from 'vue';
import { useStore, ActionTypes } from '../store';
import { useRouter } from '../router';
import { ApiError, extractErrorMessage } from '../utils/errorMessage';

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
      errorMessageList: [] as string[],
    });
    const store = useStore();
    const router = useRouter();

    const validate = () => {
      if (!state.email) {
        state.errorMessageList.push('アドレスの入力は必須です');
      }
      if (!state.password) {
        state.errorMessageList.push('パスワードの入力は必須です');
      }
      return state.errorMessageList.length ? true : false;
    };

    //ログイン
    const login = async () => {
      state.errorMessageList = [];
      if (validate()) {
        return;
      }
      const data = {
        email: state.email,
        password: state.password,
      };

      //jwt取得
      try {
        await store.dispatch(ActionTypes.LOGIN, data);
        //ユーザのいいね一覧取得
        store.dispatch(ActionTypes.GOOD);
        //ホーム画面へ移動
        router.push('home');
      } catch (err) {
        state.errorMessageList.push(extractErrorMessage(err as ApiError, fieldLabels, 'ログインに失敗しました。'));
      }
    };
    return { state, login };
  },
});
</script>

<style scoped>
.login-page {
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
.info {
  border: black 2px dashed;
  /* 固定幅(400px)だと375px幅のスマホで横はみ出しが発生するため、
     max-widthに変更してコンテナ幅に収まるようにする */
  width: 100%;
  max-width: 400px;
  margin: auto;
  box-sizing: border-box;
}
</style>
