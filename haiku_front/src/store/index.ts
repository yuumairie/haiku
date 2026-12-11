import {
  createStore,
  MutationTree,
  ActionContext,
  ActionTree,
  GetterTree,
  Store as VuexStore,
  CommitOptions,
  DispatchOptions,
  createLogger,
} from 'vuex';
import axios from 'axios';
import { GoodModel, FollowModel } from '../types/task.d';

// リロードしてもログイン状態を保持するためのlocalStorageキー
const JWT_STORAGE_KEY = 'haiku_jwt';
// アクセストークン(有効期限60分)が切れた際に、再ログインなしで新しい
// アクセストークンを取得するためのリフレッシュトークン用キー
const REFRESH_JWT_STORAGE_KEY = 'haiku_refresh_jwt';

const loadStoredToken = (): string => {
  try {
    return localStorage.getItem(JWT_STORAGE_KEY) || '';
  } catch (e) {
    console.error(e);
    return '';
  }
};

const persistToken = (token: string): void => {
  try {
    localStorage.setItem(JWT_STORAGE_KEY, token);
  } catch (e) {
    console.error(e);
  }
};

const clearStoredToken = (): void => {
  try {
    localStorage.removeItem(JWT_STORAGE_KEY);
  } catch (e) {
    console.error(e);
  }
};

const loadStoredRefreshToken = (): string => {
  try {
    return localStorage.getItem(REFRESH_JWT_STORAGE_KEY) || '';
  } catch (e) {
    console.error(e);
    return '';
  }
};

const persistRefreshToken = (token: string): void => {
  try {
    localStorage.setItem(REFRESH_JWT_STORAGE_KEY, token);
  } catch (e) {
    console.error(e);
  }
};

const clearStoredRefreshToken = (): void => {
  try {
    localStorage.removeItem(REFRESH_JWT_STORAGE_KEY);
  } catch (e) {
    console.error(e);
  }
};

// ホーム画面（皆の句）で選択中のタブ。戻るボタンで画面に戻った時にも
// 選択していたタブを復元できるよう、コンポーネントのローカル状態ではなく
// ストアで持つ
export type HomeTab = 'new' | 'following' | 'liked';

export type State = {
  name: string;
  email: string;
  jwt: string;
  refreshToken: string;
  userId: number;
  goodList: Array<GoodModel>;
  followList: Array<FollowModel>;
  homeTab: HomeTab;
};
const state: State = {
  name: '',
  email: '',
  // 起動時にlocalStorageに保存済みのJWTがあれば復元する
  jwt: loadStoredToken(),
  refreshToken: loadStoredRefreshToken(),
  userId: 0,
  goodList: [],
  followList: [],
  homeTab: 'new',
};

export enum MutationTypes {
  SET_JWT = 'SET_JWT',
  SET_REFRESH_TOKEN = 'SET_REFRESH_TOKEN',
  SET_USER_ID = 'SET_USER_ID',
  LOGOUT = 'LOGOUT',
  GOOD = 'GOOD',
  FOLLOW_LIST = 'FOLLOW_LIST',
  SET_HOME_TAB = 'SET_HOME_TAB',
}
export enum ActionTypes {
  LOGIN = 'LOGIN',
  FETCH_SESSION = 'FETCH_SESSION',
  REFRESH_TOKEN = 'REFRESH_TOKEN',
  GOOD = 'GOOD',
  FOLLOW_LIST = 'FOLLOW_LIST',
}

export type Mutations<S = State> = {
  [MutationTypes.SET_JWT](state: S, payload: string): void;
  [MutationTypes.SET_REFRESH_TOKEN](state: S, payload: string): void;
  [MutationTypes.SET_USER_ID](state: S, payload: number): void;
  [MutationTypes.LOGOUT](state: S): void;
  [MutationTypes.GOOD](state: S, payload: Array<GoodModel>): void;
  [MutationTypes.FOLLOW_LIST](state: S, payload: Array<FollowModel>): void;
  [MutationTypes.SET_HOME_TAB](state: S, payload: HomeTab): void;
};

const mutations: MutationTree<State> & Mutations = {
  // jwtのセット＋localStorageへの永続化のみを行う（同期処理）。
  // 以前はこのmutationの中でユーザID取得などの非同期処理まで行っていたが、
  // Vuexのmutationは同期的であるべきという原則に反するうえ、
  // 「commit(LOGIN)した直後にgetUserIdを読む」呼び出し元(画面遷移など)が
  // userId確定前の値(0、あるいは別アカウントでログインし直した直後は前の
  // ユーザのID)を読んでしまうレースコンディションの原因になっていた
  // (例: ログイン直後すぐにプロフィール画面を開くと、一瞬だけ別人の
  // アバター画像が表示される)。非同期処理はFETCH_SESSIONアクション側に
  // 切り出し、ログインの完了(resolve)を待ってから画面遷移すれば
  // getUserIdが必ず正しい値になっているようにした。
  [MutationTypes.SET_JWT](state: State, payload: string) {
    state.jwt = payload;
    // 空文字列(ログアウト相当)の場合はlocalStorageにkeyごと残らないよう
    // clearStoredToken()(removeItem)を使う。persistToken('')のまま
    // setItemしてしまうと、キー自体は残って値だけ空文字列になり、
    // localStorage.getItem()がnullではなく''を返してしまう
    // (元のclearStoredToken()を使っていた実装からの退行だった)。
    if (payload) {
      persistToken(payload);
    } else {
      clearStoredToken();
    }
  },

  // リフレッシュトークンのセット＋永続化のみを行う（同期処理）。
  // SET_JWTと同じ理由で、空文字列の場合はkeyごと削除する。
  [MutationTypes.SET_REFRESH_TOKEN](state: State, payload: string) {
    state.refreshToken = payload;
    if (payload) {
      persistRefreshToken(payload);
    } else {
      clearStoredRefreshToken();
    }
  },

  // userIdのセットのみを行う（同期処理）
  [MutationTypes.SET_USER_ID](state: State, payload: number) {
    state.userId = payload;
  },

  // logout mutation
  [MutationTypes.LOGOUT](state: State) {
    state.jwt = '';
    state.refreshToken = '';
    state.userId = 0;
    state.name = '';
    state.email = '';
    state.goodList = [];
    state.followList = [];
    // 購読中・いいねタブはログイン前提のため、ログアウト時は新着に戻す
    state.homeTab = 'new';
    clearStoredToken();
    clearStoredRefreshToken();
  },

  // good mutation
  [MutationTypes.GOOD](state: State, payload: Array<GoodModel>) {
    state.goodList = payload;
  },

  // follow list mutation
  [MutationTypes.FOLLOW_LIST](state: State, payload: Array<FollowModel>) {
    state.followList = payload;
  },

  // ホーム画面のタブ選択状態を保持するmutation
  [MutationTypes.SET_HOME_TAB](state: State, payload: HomeTab) {
    state.homeTab = payload;
  },
};

type AugmentedActionContext = {
  commit<k extends keyof Mutations>(
    key: k,
    payload: Parameters<Mutations[k]>[1],
  ): ReturnType<Mutations[k]>;
} & Omit<ActionContext<State, State>, 'commit'>;

export interface Actions {
  [ActionTypes.LOGIN](
    { commit, dispatch }: AugmentedActionContext,
    payload: {
      email: string;
      password: string;
    },
  ): Promise<string>;

  // 保存済み(またはセット済み)のjwtを前提に、ユーザID・フォロー一覧を
  // 取得してstoreへ反映する。ページ再読み込み時のセッション復元と、
  // LOGINアクションの両方から使う共通処理（呼び出し前にjwtがstateに
  // セット済みであること）。
  [ActionTypes.FETCH_SESSION]({ commit }: AugmentedActionContext): Promise<void>;

  // 保存済みのリフレッシュトークンを使って新しいアクセストークンを取得する。
  // axiosの共通インターセプタが、アクセストークン切れ(401)を検知した際に
  // 呼び出す。リフレッシュトークン自体が無効・期限切れの場合はこの
  // Promiseがreject されるので、呼び出し側(インターセプタ)でログアウト
  // 処理を行う。
  [ActionTypes.REFRESH_TOKEN]({ commit }: AugmentedActionContext): Promise<string>;

  // GOOD/FOLLOW_LISTはasync関数化した(Promise<void>を返す)ため、
  // インターフェース側の戻り値もPromise<void>に合わせる。
  [ActionTypes.GOOD]({ commit }: AugmentedActionContext): Promise<void>;

  [ActionTypes.FOLLOW_LIST]({ commit }: AugmentedActionContext): Promise<void>;
}

export const actions: ActionTree<State, State> & Actions = {
  // login action: ログインフォームからの新規ログイン。
  // トークン取得→(FETCH_SESSIONで)ユーザID・フォロー一覧の取得まで
  // すべて完了してからresolveする。このPromiseの完了を待ってから画面
  // 遷移・getUserIdの参照を行うかぎり、レースコンディションは起きない。
  async [ActionTypes.LOGIN]({ commit, dispatch }, data) {
    const res = await axios.post('/authen/jwt/create', data);
    commit(MutationTypes.SET_JWT, res.data.access);
    commit(MutationTypes.SET_REFRESH_TOKEN, res.data.refresh);
    await dispatch(ActionTypes.FETCH_SESSION);
    return res.data.access;
  },

  // リフレッシュトークンで新しいアクセストークンを取得する。
  // (リフレッシュ自体はaxiosの共通インターセプタでのみ呼ばれ、画面からは
  //  直接呼ばない想定のため、ヘッダは素のaxiosで組み立てる)
  async [ActionTypes.REFRESH_TOKEN]({ commit }) {
    const res = await axios.post('/authen/jwt/refresh', { refresh: state.refreshToken });
    commit(MutationTypes.SET_JWT, res.data.access);
    return res.data.access;
  },

  // 保存済み(またはセット済み)のjwtを使ってユーザID・フォロー一覧を取得し
  // storeへ反映する。ページ再読み込み時のセッション復元と、LOGINアクション
  // の両方から呼ばれる共通処理。トークンが無効・期限切れの場合はログイン
  // 状態をクリアする。
  async [ActionTypes.FETCH_SESSION]({ commit }) {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `JWT ${state.jwt}`,
    };
    try {
      const res = await axios.get('/api/myprofile/', { headers: headers });
      const userId = res.data[0].id;
      commit(MutationTypes.SET_USER_ID, userId);
      try {
        const followRes = await axios.get('/api/follows/', {
          headers: headers,
          params: { follower: userId },
        });
        commit(MutationTypes.FOLLOW_LIST, followRes.data);
      } catch (followErr) {
        console.error(followErr);
      }
    } catch (err) {
      console.error(err);
      commit(MutationTypes.SET_JWT, '');
      commit(MutationTypes.SET_USER_ID, 0);
    }
  },

  // good action
  async [ActionTypes.GOOD]({ commit }) {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `JWT ${state.jwt}`,
    };
    try {
      const res = await axios.get('/api/goods/', {
        headers: headers,
      });
      commit(MutationTypes.GOOD, res.data);
    } catch (err) {
      console.error(err);
    }
  },

  // follow list action（フォロー・フォロー解除のたびに最新化する）
  async [ActionTypes.FOLLOW_LIST]({ commit }) {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `JWT ${state.jwt}`,
    };
    try {
      const res = await axios.get('/api/follows/', {
        headers: headers,
        params: { follower: state.userId },
      });
      commit(MutationTypes.FOLLOW_LIST, res.data);
    } catch (err) {
      console.error(err);
    }
  },
};
export type Getters = {
  getToken(state: State): string;
  getUserId(state: State): number;
  getGoodList(state: State): Array<GoodModel>;
  getFollowList(state: State): Array<FollowModel>;
  getHomeTab(state: State): HomeTab;
};

export const getters: GetterTree<State, State> & Getters = {
  getToken: (state) => {
    return state.jwt;
  },
  getUserId: (state) => {
    return state.userId;
  },
  getGoodList: (state) => {
    return state.goodList;
  },
  getFollowList: (state) => {
    return state.followList;
  },
  getHomeTab: (state) => {
    return state.homeTab;
  },
};

export type Store = Omit<VuexStore<State>, 'commit' | 'getters' | 'dispatch'> & {
  commit<k extends keyof Mutations, P extends Parameters<Mutations[k]>[1]>(
    key: k,
    payload: P,
    options?: CommitOptions,
  ): ReturnType<Mutations[k]>;
} & {
  getters: {
    [K in keyof Getters]: ReturnType<Getters[K]>;
  };
} & {
  dipatch<K extends keyof Actions>(
    key: K,
    payload: Parameters<Actions[K]>[1],
    options?: DispatchOptions,
  ): ReturnType<Actions[K]>;
};

export const store = createStore({
  state,
  mutations,
  actions,
  getters,
  plugins: [createLogger()],
});

export const useStore = () => {
  return store;
};
