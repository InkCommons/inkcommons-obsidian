// Obsidian adaptation, 2026-12-16. Disable standalone URL mode in the CommonJS build.
// SPDX-License-Identifier: AGPL-3.0-or-later
// DIAG-010. The three shipped files share one trusted, local application directory.
const expectedFrameDigest = '36bc1c4d6e81cf2b975567b33f3fcb82ce806739941745b76ffdee510d49d200';

// Both loading modes use the same sandbox and message protocol. The packager pins
// the exact UTF-8 bytes accepted from a single-file (e.g. CommonJS) host.
export function createMermaidRenderer({ rendererHtml } = {}) {
  let verification;
  function verify() {
    if (typeof rendererHtml !== 'string' || rendererHtml.length > 8_000_000 || !globalThis.crypto?.subtle) {
      return Promise.resolve(false);
    }
    verification ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(rendererHtml)).then(bytes =>
      Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('') === expectedFrameDigest);
    return verification;
  }
  return async function render(source, options = {}) {
    try {
      if (options.signal?.aborted) return {status:'cancelled'};
      if (rendererHtml !== undefined && !await verify()) return {status:'unavailable'};
      return await renderInFrame(source, options, rendererHtml);
    } catch { return {status:'unavailable'}; }
  };
}

export const renderMermaid = createMermaidRenderer();

function renderInFrame(source, { signal }, rendererHtml) {
  if (signal?.aborted) return Promise.resolve({ status: 'cancelled' });
  if (typeof source !== 'string' || !source.trim()) return Promise.resolve({ status: 'invalid' });
  if (source.length > 8192) return Promise.resolve({ status: 'unsupported' });
  if (!globalThis.document?.body) return Promise.resolve({ status: 'unavailable' });

  return new Promise(resolve => {
    const frame = document.createElement('iframe');
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish({ status: 'unavailable' }), 10000);
    function finish(result) {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
      frame.onload = frame.onerror = null;
      channel.port1.close();
      channel.port2.close();
      frame.remove();
      resolve(result);
    }
    function cancel() { finish({ status: 'cancelled' }); }
    channel.port1.onmessage = ({ data }) => {
      if (data === 'ready') { channel.port1.postMessage(source); return; }
      if (data?.status === 'rendered' && typeof data.svg === 'string' && data.svg.length <= 1_000_000 &&
          Number.isSafeInteger(data.width) && data.width > 0 && Number.isSafeInteger(data.height) && data.height > 0) {
        finish(data);
      } else {
        finish({ status: ['invalid','unsupported'].includes(data?.status) ? data.status : 'unavailable' });
      }
    };
    signal?.addEventListener('abort', cancel, { once: true });
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.referrerPolicy = 'no-referrer';
    frame.tabIndex = -1;
    frame.inert = true;
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1024px;height:768px;visibility:hidden;pointer-events:none';
    frame.onload = () => {
      frame.onload = null;
      frame.contentWindow?.postMessage('pwo-mermaid', '*', [channel.port2]);
    };
    frame.onerror = () => finish({ status: 'unavailable' });
    if (rendererHtml !== undefined) frame.srcdoc = rendererHtml;
    else { finish({ status: 'unavailable' }); return; }
    document.body.append(frame);
  });
}
