# pi-warp-notifications

A [Pi](https://github.com/earendil-works/pi) package that sends native [Warp](https://www.warp.dev/) CLI-agent notifications from Pi lifecycle events.

It uses Warp's OSC 777 CLI-agent notification protocol:

```text
ESC ] 777 ; notify ; warp://cli-agent ; <json-payload> BEL
```

## Features

- Notifies when Pi starts working on a prompt (`prompt_submit`).
- Notifies when Pi finishes a task (`stop`).
- Notifies when Pi is about to run high-attention tools (`permission_request` for `bash`, `edit`, and `write`).
- Provides `/warp-notify-test` for manual verification.
- No-ops outside Warp by default.

## Install

Install directly from GitHub:

```bash
pi install git:github.com/kanatamon/pi-warp-notifications
```

Then reload Pi:

```text
/reload
```

## Test

Inside Pi running in Warp:

```text
/warp-notify-test
```

You should see a Warp notification from Pi.

## Configuration

Disable all notifications:

```bash
PI_WARP_NOTIFY=0 pi
```

Disable tool-call notifications only:

```bash
PI_WARP_NOTIFY_TOOLS=0 pi
```

## Events

| Pi hook | Warp event |
| --- | --- |
| `before_agent_start` | `prompt_submit` |
| `agent_end` | `stop` |
| `tool_call` for `bash`, `edit`, `write` | `permission_request` |
| `/warp-notify-test` | `idle_prompt` |

## Notes

The extension writes the OSC sequence to `stdout`, which works when Pi is attached to a Warp terminal. It intentionally avoids writing to `/dev/tty`, because that can fail in harnessed or non-interactive contexts.

The extension only emits notifications when Warp is detected through `TERM_PROGRAM=WarpTerminal` or `WARP_*` environment variables.

## License

MIT
