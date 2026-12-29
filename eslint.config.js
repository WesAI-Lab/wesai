import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'vscode-extension/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
