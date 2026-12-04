# pi-omlx

Pi extensions for [oMLX](https://github.com/jundot/omlx) — local model serving on Apple Silicon.

Three small extensions that make Pi behave well when the model runs on a local oMLX server:

## Extensions

### `extensions/omlx-follow.js`

Follow the model selected in the oMLX app instead of keeping a stale pick.

oMLX never pushes its selection to Pi: `/v1/models` just lists everything it can serve. The one place oMLX reports *which* model the user picked is `GET /health` → `default_model`, so this extension reads that on session start and switches the session to it. Catalog metadata still lives in `models.json`.

- Command: `/omlx-follow` — force a switch to the oMLX-selected model.
- Knobs: `OMLX_URL` (default: derived from the active model's `baseUrl`), `OMLX_FOLLOW=off` to disable automatic switching.

### `extensions/omlx-bounded-compaction.js`

Keep local-model compaction summaries bounded. Large handoffs repeatedly exhaust output limits on local models, so this extension:

- Builds a size-bounded summarization input (head/tail clipping per message, previous handoff capped).
- Uses a verbatim transcript-excerpt fallback when the summary would exceed the local model's limits (e.g. large Inkling handoffs) or the summary itself hits a `length` stop.
- Disables thinking/reasoning for the compaction turn and caps `max_tokens`.
- Fails safe: if anything goes wrong, compaction is cancelled and the original session history stays on disk.

### `extensions/omlx-length-recovery.js`

Recover full-output `length` stops (Pi already handles context-clamped replies). When a local model hits the output limit mid-reply:

- Continues the turn with a hidden instruction to resume from the cutoff without repeating completed work.
- Turns reasoning down (`thinking_budget`, `enable_thinking`, `reasoning_effort`) on the recovery request to leave room for output.
- Stops after 2 attempts and notifies, rather than looping forever.

## Install

As a Pi package (recommended):

```bash
pi install npm:pi-omlx-suite
# or straight from git, no npm needed:
pi install git:github.com/PRELVAS94/pi-omlx@main
```

Or copy the files you want into `~/.pi/agent/extensions/`:

```bash
cp extensions/omlx-*.js ~/.pi/agent/extensions/
```

Then restart Pi (or `/reload`). All three are inert unless the active model's provider is `omlx` (follow also respects `OMLX_FOLLOW`).

## License

MIT