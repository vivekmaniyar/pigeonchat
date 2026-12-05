# Pigeonchat frontend

React app built with [Vite](https://vite.dev).

## Scripts

| Command           | What it does                                               |
| ----------------- | ---------------------------------------------------------- |
| `npm start`       | Dev server on http://localhost:3000 (alias: `npm run dev`) |
| `npm run build`   | Production build into `build/`                             |
| `npm run preview` | Serve the production build on http://localhost:3000        |
| `npm run doctor`  | Run React Doctor                                           |

## Environment

Copy `.env.example` to `.env.local`. Variables are baked in at build time and
read through `import.meta.env`. Only names starting with `REACT_APP_` or
`VITE_` reach the browser.

Files containing JSX must use the `.jsx` extension.
