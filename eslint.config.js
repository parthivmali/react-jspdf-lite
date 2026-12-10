import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist-lib/**', 'coverage/**', 'node_modules/**', 'tests/output/**', '.compare/**', '.stryker-tmp/**', 'reports/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs', 'examples/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly', console: 'readonly', URL: 'readonly', Buffer: 'readonly', performance: 'readonly',
        setTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly', fetch: 'readonly',
      },
    },
  },
  {
    files: ['src/lib/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
      'no-console': 'error',
      'no-warning-comments': ['error', { terms: ['todo', 'fixme'], location: 'anywhere' }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'fs', 'path', 'zlib', 'stream', 'buffer', 'crypto'],
              message: 'Node built-ins only in src/lib/platform/node.',
            },
            { group: ['react', 'react-dom', 'react/*'], message: 'The library must not depend on React.' },
            { regex: '^[^./]', message: 'Zero runtime dependencies: relative imports only.' },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression > SpreadElement',
          message: 'Spreading arrays into calls overflows the stack on large data.',
        },
        { selector: 'TSEnumDeclaration', message: 'Use string-literal unions + const maps (enums are not tree-shakeable).' },
      ],
    },
  },
  { files: ['src/lib/platform/node/**/*.ts'], rules: { 'no-restricted-imports': 'off' } },
)
