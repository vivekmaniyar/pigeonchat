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

`npm run doctor` passes `--no-telemetry`, so no score or crash reports are sent to the React Doctor API. It still runs the Socket.dev dependency check, which sends package names. To skip it for one run, use `npm --prefix Frontend run doctor -- --no-supply-chain` (from the root, `npm run doctor -- --no-supply-chain` would hand the flag to the nested npm command instead of React Doctor); to skip it always, add the flag to the `doctor` script in `Frontend/package.json`.

React Doctor also runs in CI on every pull request and push to `master` (`.github/workflows/react-doctor.yml`). It posts a summary comment but does not fail the check. A Claude Code skill for it lives in `.claude/skills/react-doctor`. To scan staged React files before each commit, run `npx react-doctor install` from `Frontend/` on your machine; git hooks are local and are not committed. The generated hook runs from the repo root and looks for `./node_modules/.bin/react-doctor`, which does not exist there, so edit `.git/hooks/pre-commit` to call `./Frontend/node_modules/.bin/react-doctor --staged --blocking warning --project Frontend --no-telemetry` instead; otherwise it falls back to downloading `react-doctor@latest` through npx on every commit and scans without the React rules.

## Video calls

Video calls are peer-to-peer [WebRTC](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API). Audio and video go directly between the participants' browsers; the backend only checks that callers are members of the chat and relays connection setup messages (SDP offers/answers and ICE candidates) over the existing socket.io connection. There is no third-party video SDK or account.

- **1:1 and group calls.** Every participant connects to every other one (a mesh), so each person uploads one stream per other participant. Calls are capped at 6 people (`MAX_CALL_PARTICIPANTS` in `Backend/callSignaling.js`); beyond that a media server (SFU) is needed.
- **Signaling protocol.** Documented at the top of `Backend/callSignaling.js`. The browser side is `Frontend/src/hooks/useCall.js`.
- **Browser requirements.** Camera and microphone access needs HTTPS (or `localhost`).

### STUN and TURN

Browsers find a direct route to each other with STUN. Google's public STUN servers are used unless `STUN_URLS` is set. When a direct route is impossible (strict NATs, corporate firewalls, some mobile networks), media must be relayed through a TURN server, or the call won't connect. Without TURN most calls still work, but some fail.

To add TURN, run [coturn](https://github.com/coturn/coturn) on a server with a public IP and configure it for time-limited credentials:

```ini
# /etc/turnserver.conf
listening-port=3478
tls-listening-port=5349
fingerprint
use-auth-secret
static-auth-secret=<long random string, same as TURN_SECRET>
realm=turn.example.com
cert=/etc/letsencrypt/live/turn.example.com/fullchain.pem
pkey=/etc/letsencrypt/live/turn.example.com/privkey.pem
# Media relay ports; open these (UDP) in the firewall along with 3478 and 5349.
min-port=49152
max-port=65535
# Chat members get TURN credentials, so stop them using the relay to reach
# internal hosts: private, shared (CGNAT), link-local (incl. cloud metadata
# at 169.254.169.254) and IPv6 unique-local/link-local ranges, plus
# multicast. Loopback is already refused unless allow-loopback-peers is set.
no-multicast-peers
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff
```

Recent coturn releases deny some of these by default; listing them explicitly keeps older releases safe too. If the TURN server sits in a VPC, also deny that VPC's own address range.

Then set on the backend (see `Backend/.env.example`):

```bash
TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349?transport=tcp
TURN_SECRET=<the static-auth-secret above>
```

The backend hands each signed-in chat member a credential valid for `TURN_TTL` seconds (default 24 hours) from `GET /calls/ice-servers`. The secret itself never leaves the server. Relayed calls use the TURN server's bandwidth, so size it for your expected traffic.
