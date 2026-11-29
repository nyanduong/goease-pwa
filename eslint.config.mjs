import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import { readdirSync } from 'node:fs';
import { URL } from 'node:url';

const modules = readdirSync(new URL('./server/src/modules/', import.meta.url), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const forbiddenLayers = {
  routes: ['services', 'repositories', 'providers', 'security', 'seeds'],
  controllers: ['repositories', 'routes', 'providers', 'seeds'],
  services: ['controllers', 'routes', 'middleware', 'seeds'],
  repositories: [
    'controllers',
    'routes',
    'middleware',
    'services',
    'providers',
    'seeds',
  ],
  rules: [
    'controllers',
    'routes',
    'middleware',
    'services',
    'repositories',
    'providers',
    'seeds',
  ],
  validations: [
    'controllers',
    'routes',
    'middleware',
    'services',
    'repositories',
    'providers',
    'seeds',
  ],
  providers: [
    'controllers',
    'routes',
    'middleware',
    'services',
    'repositories',
    'seeds',
  ],
  security: [
    'controllers',
    'routes',
    'middleware',
    'services',
    'repositories',
    'providers',
    'seeds',
  ],
};

// Apply boundaries to every present module, including future modules.
const moduleBoundaries = (name) =>
  modules
    .filter((other) => other !== name)
    .map((other) => ({
      group: [`**/${other}/**`, `!**/${other}/index.js`],
      message:
        'Use the owning module public index; never import another module implementation.',
    }));

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '.local/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['server/src/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: moduleBoundaries(null) }],
    },
  },
  {
    files: ['server/src/{config,infrastructure,shared}/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/modules/**'],
              message:
                'Config, infrastructure and shared must remain independent of business modules.',
            },
          ],
        },
      ],
    },
  },
  ...modules.flatMap((name) => [
    {
      files: [`server/src/modules/${name}/**/*.ts`],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: moduleBoundaries(name) },
        ],
      },
    },
    ...Object.entries(forbiddenLayers).map(([layer, forbidden]) => ({
      files: [`server/src/modules/${name}/${layer}/**/*.ts`],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              ...moduleBoundaries(name),
              {
                group: forbidden.map((folder) => `**/${folder}/**`),
                message:
                  'Keep the module dependency direction: routes → controllers → services → repositories.',
              },
              ...([
                'services',
                'repositories',
                'rules',
                'validations',
                'providers',
                'security',
              ].includes(layer)
                ? [
                    {
                      group: ['express', 'express/*'],
                      message:
                        'Keep HTTP request/response concerns in controllers or middleware.',
                    },
                  ]
                : []),
            ],
          },
        ],
      },
    })),
  ]),
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
    },
  },
);
