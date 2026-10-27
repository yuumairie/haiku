module.exports = {
  root: true,
  env: {
    node: true
  },
  'extends': [
    'plugin:vue/vue3-essential',
    'eslint:recommended',
    '@vue/typescript/recommended',
    'prettier'
  ],
  parserOptions: {
    ecmaVersion: 2020
  },
  rules: {
    'no-console': process.env.NODE_ENV === 'production' ? 'warn' : 'off',
    'no-debugger': process.env.NODE_ENV === 'production' ? 'warn' : 'off',
    'quotes': ['error', 'single', { avoidEscape: true }],
    // Home/Login/Post/Search/Edit/Detail/Commentなどルーティングされる画面(view)は
    // ルート名・ファイル名にそのまま対応させる単語名にしているため、このルールは無効化する。
    'vue/multi-word-component-names': 'off'
  }
}
