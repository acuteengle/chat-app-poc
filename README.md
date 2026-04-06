# Realtime 1:1 Chat POC

Minimal messaging proof-of-concept using:

- Vite + React + TypeScript
- Supabase Auth
- Supabase Postgres
- Supabase Realtime
- Tailwind CSS (dark theme)

## Features

- Sign up / sign in
- Create 1:1 chats by selecting another user's email
- Exactly one chat per user pair (enforced in DB)
- List chats for current user
- View messages in chronological order
- Send messages and receive instantly via Realtime

## 1) Configure environment variables

Copy values from your Supabase project:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

`VITE_SITE_URL` should be:

- `http://localhost:5173` during local development
- your Netlify URL after deploy (for example `https://your-site.netlify.app`)

## 2) Run the SQL migration in Supabase

In your Supabase dashboard:

1. Open SQL Editor.
2. Run `supabase/migrations/001_init_chat_schema.sql`.

This creates all required tables, RLS policies, indexes, and profile sync trigger.

## 3) Disable email confirmation (for your requested V1 flow)

In Supabase dashboard:

1. Open **Authentication** -> **Providers** -> **Email**.
2. Disable **Confirm email**.

## 4) Start the app

```bash
npm install
npm run dev
```

## 5) Netlify deployment

This repo includes `netlify.toml` with SPA redirects.

In Netlify, set environment variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_SITE_URL` (your production site URL)
# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
