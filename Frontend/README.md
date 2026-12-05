# Pigeonchat frontend

React app built with [Vite](https://vite.dev).

## Scripts

| Command           | What it does                                        |
| ----------------- | --------------------------------------------------- |
| `npm run dev`     | Dev server on http://localhost:5173                 |
| `npm run build`   | Production build into `dist/`                       |
| `npm run preview` | Serve the production build on http://localhost:4173 |
| `npm run doctor`  | Run React Doctor                                    |

## Environment

Copy `.env.example` to `.env.local`. Only `VITE_*` variables reach the app,
through `import.meta.env`, and they are baked in at build time.

| Variable             | Purpose                                                 |
| -------------------- | ------------------------------------------------------- |
| `VITE_API_URL`       | Backend URL (defaults to the deployed DigitalOcean app) |
| `VITE_GIPHY_API_KEY` | Giphy API key for GIF search                            |

The backend only accepts browser requests from origins listed in its
`CORS_ORIGIN`; for local development set it to `http://localhost:5173`.
