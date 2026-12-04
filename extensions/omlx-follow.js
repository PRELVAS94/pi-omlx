// Follow the model selected in the oMLX app instead of keeping a stale pick.
//
// oMLX never pushes its selection to pi: /v1/models just lists everything it
// can serve, and pi's catalog for a custom provider is whatever models.json
// declares. The one place oMLX reports *which* model the user picked is
// GET /health -> default_model, so this extension reads that and switches the
// session to it. Catalog metadata still lives in models.json.
//
// Knobs: OMLX_URL (default: derived from the active model's baseUrl),
//        OMLX_FOLLOW=off to disable the automatic switch.

const HEALTH_TIMEOUT_MS = 1500;

function rootUrl(model) {
  const configured = process.env.OMLX_URL;
  const base = configured || model?.baseUrl || "http://127.0.0.1:8000/v1";
  return base.replace(/\/+$/, "").replace(/\/v1$/, "");
}

async function selectedModel(model) {
  const response = await fetch(`${rootUrl(model)}/health`, {
    signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`/health returned ${response.status}`);
  const payload = await response.json();
  const id = payload?.default_model;
  return typeof id === "string" && id ? id : undefined;
}

async function follow(pi, ctx, { force = false, verbose = false } = {}) {
  try {
    const wanted = await selectedModel(ctx.model);
    if (!wanted) return;
    if (!force && ctx.model?.id === wanted) return;

    const model = ctx.modelRegistry.find("omlx", wanted);
    if (!model) {
      ctx.ui.notify(
        `oMLX is serving "${wanted}" but models.json has no entry for it — add one to switch automatically.`,
        "warning",
      );
      return;
    }
    const switched = await pi.setModel(model);
    ctx.ui.notify(
      switched
        ? `oMLX selection → ${model.name ?? wanted}`
        : `oMLX is serving "${wanted}" but no credentials resolve for it.`,
      switched ? "info" : "error",
    );
  } catch (error) {
    if (verbose) ctx.ui.notify(`omlx-follow: ${error.message}`, "warning");
  }
}

export default function omlxFollow(pi) {
  pi.registerCommand("omlx-follow", {
    description: "Switch this session to the model currently selected in oMLX",
    handler: async (_args, ctx) => {
      await follow(pi, ctx, { force: true, verbose: true });
    },
  });

  pi.on("session_start", async (event, ctx) => {
    if (process.env.OMLX_FOLLOW === "off") return;
    if (ctx.model?.provider !== "omlx") return;
    await follow(pi, ctx, { verbose: event?.reason === "startup" });
  });
}
