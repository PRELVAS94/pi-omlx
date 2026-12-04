// Pi already compacts and retries context-clamped replies. Recover full-output
// length stops too, with a finite limit and less reasoning on the next request.
export const MAX_RECOVERIES = 2;

export default function lengthRecovery(pi) {
  let attempts = 0;
  let recoverNextRequest = false;
  const reset = () => { attempts = 0; recoverNextRequest = false; };
  pi.on('input', reset);
  pi.on('session_start', reset);
  pi.on('before_provider_request', (event, ctx) => {
    if (ctx.model?.provider !== 'omlx' || !recoverNextRequest) return;
    recoverNextRequest = false;
    return { ...event.payload, thinking_budget: ctx.model.id?.startsWith("Inkling") ? 128 : 0,
      chat_template_kwargs: { ...event.payload.chat_template_kwargs,
        enable_thinking: false, preserve_thinking: false, reasoning_effort: ctx.model.id.startsWith("Qwen4") ? "off" : "none" },
      reasoning_effort: ctx.model.id.startsWith("Qwen4") ? "off" : "none" };
  });
  pi.on('turn_end', (event, ctx) => {
    if (ctx.model?.provider !== 'omlx' || event.message?.stopReason !== 'length') return;
    // Let core handle early length stops and tool calls in its normal order.
    if (event.message.content.some(c => c.type === 'toolCall')) return;
    if ((event.message.usage?.output ?? 0) < ctx.model.maxTokens) return;
    if (attempts >= MAX_RECOVERIES) {
      ctx.ui.notify('oMLX hit the output limit repeatedly; automatic continuation stopped after two attempts.', 'warning');
      return;
    }
    attempts += 1;
    recoverNextRequest = true;
    const hasText = event.message.content.some(c => c.type === 'text' && c.text.trim());
    ctx.ui.notify(`Continuing truncated oMLX reply (${attempts}/${MAX_RECOVERIES})`, 'info');
    return {
      entries: [...event.entries,
        ...(!hasText ? [{ type: 'context_edit', targetId: event.messageEntryId, replacement: null }] : []),
        { type: 'custom_message', customType: 'omlx-length-recovery', display: false,
          content: hasText
            ? 'The response reached its output limit. Continue from the cutoff without repeating completed work. Use tools to finish the current user task and keep the final answer concise.'
            : 'The response reached its output limit during reasoning. Complete the current user task now. Prefer concrete tool actions and a concise answer; do not repeat the plan.' },
      ],
      continue: true,
    };
  });
}
