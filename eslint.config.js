import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'android/**/*',
      '.stockfish-runtime/**/*',
      '.runtime-data/**/*',
      '.signing/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
