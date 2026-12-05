# Introduction

Pigeonchat is an online chat application that allows users to communicate with each other in real-time over the internet. With pigeonchat, users can send messages, share files, and participate in group conversations with other users. Pigeonchat also offers a range of additional features, including the ability to make video calls and send emojis and other forms of media. Pigeonchat is a user-friendly and intuitive chat application that makes it easy for people to stay connected with their friends, family, and colleagues. Whether you're looking to chat with a small group of friends or to join a larger community conversation, pigeonchat has you covered.

## Development

Linting and formatting run from the repository root with [oxlint](https://oxc.rs/docs/guide/usage/linter) and [oxfmt](https://oxc.rs/docs/guide/usage/formatter); React health checks run with [React Doctor](https://react.doctor).

```bash
npm install            # root tooling (oxlint, oxfmt)
npm install --prefix Frontend
```

| Command             | What it does                                 |
| ------------------- | -------------------------------------------- |
| `npm run lint`      | Lint Backend and Frontend (`.oxlintrc.json`) |
| `npm run lint:fix`  | Apply safe lint fixes                        |
| `npm run fmt`       | Format all files (`.oxfmtrc.json`)           |
| `npm run fmt:check` | Check formatting without writing             |
| `npm run doctor`    | Run React Doctor on the frontend             |
| `npm run check`     | All of the above checks                      |

`npm run doctor` passes `--no-telemetry`, so no score or crash reports are sent to the React Doctor API. It still runs the Socket.dev dependency check, which sends package names; add `--no-supply-chain` to skip it.

React Doctor also runs in CI on every pull request and push to `master` (`.github/workflows/react-doctor.yml`). It posts a summary comment but does not fail the check. A Claude Code skill for it lives in `.claude/skills/react-doctor`. To scan staged React files before each commit, run `npx react-doctor install` from `Frontend/` on your machine; git hooks are local and are not committed.
