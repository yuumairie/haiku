<template>
  <div class="root">
    <header id="nav">
      <h1 class="nav-bar" @click="goToHome()">
        <img class="header-image" :src="require('@/assets/images/ヘッダ2.png')" />
      </h1>
      <button
        class="menu-toggle"
        type="button"
        :aria-expanded="isMenuOpen"
        aria-label="メニューを開閉する"
        @click="isMenuOpen = !isMenuOpen"
      >
        <span class="menu-toggle-bar"></span>
        <span class="menu-toggle-bar"></span>
        <span class="menu-toggle-bar"></span>
      </button>
      <div class="icons" :class="{ open: isMenuOpen }">
        <router-link to="/register" v-if="!jwt" @click="isMenuOpen = false">
          <div class="icon">
            <img style="height: 20px" :src="require('@/assets/images/登録.png')" />
            新規登録
          </div></router-link
        >
        <router-link to="/login" v-if="!jwt" @click="isMenuOpen = false">
          <div class="icon">
            <img style="height: 20px" :src="require('@/assets/images/ログイン.png')" />
            ログイン
          </div></router-link
        >
        <router-link to="/myprofile" v-if="jwt" @click="isMenuOpen = false">
          <div class="icon">プロフィール</div></router-link
        >
        <div class="icon logout" v-if="jwt" @click="logout()">ログアウト</div>
      </div>
    </header>
    <div class="content">
      <router-view />
      <div class="footer">Copyright © 2020 Inc. Co., Ltd., All Rights Unreserved.</div>
    </div>
    <!-- APIエラー等の共通トースト表示。アプリ全体でここ1箇所だけに置く -->
    <GlobalToast />
  </div>
</template>
<script lang="ts">
import { computed, defineComponent, ref } from 'vue';
import { useRouter } from '../src/router';
import { MutationTypes, useStore } from './store';
import GlobalToast from './components/GlobalToast.vue';

export default defineComponent({
  components: { GlobalToast },
  setup() {
    const store = useStore();
    const router = useRouter();
    const jwt = computed(() => {
      return store.getters.getToken;
    });

    // スマホ幅でのハンバーガーメニューの開閉状態
    const isMenuOpen = ref(false);

    const goToHome = () => {
      isMenuOpen.value = false;
      router.push('/home');
    };

    //ログアウト
    const logout = () => {
      store.commit(MutationTypes.LOGOUT);
      isMenuOpen.value = false;
      router.push('/login');
    };

    return { goToHome, logout, jwt, isMenuOpen };
  },
});
</script>
<style scoped>
#app {
  font-family: Avenir, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: center;
  color: #2c3e50;
}
.header-image {
  width: 100%;
  /* #navはbox-sizing: border-box(グローバルreset)のため、
     height: 40pxにはborder-bottom: 2pxも含まれ、実際にロゴ画像を
     置ける内側の高さは38pxしかない。ここをheight: 40pxのままにすると
     画像が2pxだけ#navの下端からはみ出し、画像自体の下端の色が
     背景のfloralwhiteに近いクリーム系であるため、その2px分だけ
     border-bottomの黒い線をロゴの真下だけ覆い隠してしまっていた
     (アイコン文字部分は画像ほど高さがなくはみ出さないため線が
     見えており、ロゴの下だけ線が途切れて見える原因だった)。
     #navの内側の高さに合わせて38pxにし、はみ出さないようにする。 */
  height: 38px;
  object-fit: cover;
  object-position: center;
  display: block;
}
#app #nav {
  position: fixed;
  background-color: floralwhite;
  color: black;
  text-align: left;
  height: 40px;
  width: 100%;
  margin: 0;
  top: 0;
  left: 0;
  border-bottom: black 2px solid;
  opacity: 0.9;
  z-index: 1030;
  display: flex;
  align-items: center;
}
#nav .btn {
  background-color: white;
  color: black;
}
#nav .nav-bar {
  cursor: pointer;
}
#nav .icon {
  width: 98px;
  margin-right: 15px;
}
#nav .icon.logout {
  cursor: pointer;
}
#nav .icons {
  display: flex;
  margin-left: auto;
}

/* ハンバーガーメニューのボタン。PC幅(576px超)では非表示 */
.menu-toggle {
  display: none;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  width: 32px;
  height: 32px;
  margin-left: auto;
  padding: 0;
  background: none;
  border: none;
  cursor: pointer;
}
.menu-toggle-bar {
  display: block;
  width: 100%;
  height: 2px;
  background-color: black;
}

/* スマホ幅(576px以下): ナビゲーションをハンバーガーメニューに折りたたむ。
   #navがposition: fixedなので、.iconsをposition: absoluteにすると
   #navを基準に配置される(= ヘッダーのすぐ下に幅いっぱいで重なって表示され、
   .contentのmargin-topなど他のレイアウトには影響しない)。 */
@media (max-width: 576px) {
  .nav-bar {
    flex: 1 1 auto;
    min-width: 0;
  }
  /* コンテナ(.nav-bar)が狭くなると、従来のobject-fit: coverでは
     画像の水平方向の中心を基準に切り取られる。この画像は左側に
     挿絵、右側に大きく「ハイク友の会」の文字が配置されており、
     画像全体の中心点は文字側に寄っているため、幅が狭くなるほど
     左の挿絵から先に大きく削れ、画面幅によって見え方(バランス)が
     バラバラになっていた。containに変更し、画像全体(挿絵+文字)を
     常に欠けさせず縮小表示することで解消する。 */
  .header-image {
    object-fit: contain;
    object-position: left center;
  }
  .menu-toggle {
    display: flex;
  }
  #nav .icons {
    display: none;
    position: absolute;
    top: 40px;
    left: 0;
    width: 100%;
    margin-left: 0;
    flex-direction: column;
    background-color: floralwhite;
    border-bottom: black 2px solid;
  }
  #nav .icons.open {
    display: flex;
  }
  #nav .icon {
    width: auto;
    margin-right: 0;
    padding: 12px 16px;
    border-top: 1px solid rgba(0, 0, 0, 0.1);
  }
}

.content {
  margin-top: 50px;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 50px);
}
.footer {
  background-color: aliceblue;
  padding: 7px 0;
  text-align: center;
  margin-top: auto;
}
</style>
<style>
/* レスポンシブ対応の土台となるグローバルな reset。
   box-sizing: border-boxにしておくことで、各画面でpadding/borderを
   含んだ100%幅指定がしやすくなる。overflow-x: hiddenは、どこかの
   要素が意図せずビューポート幅をはみ出した場合でも横スクロールバーが
   出てがたつくのを防ぐための保険。 */
*,
*::before,
*::after {
  box-sizing: border-box;
}
html,
body {
  margin: 0;
  padding: 0;
  overflow-x: hidden;
}
</style>
