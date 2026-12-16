// Runs only in the opaque, script-hash-pinned renderer document.
(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const node = String.raw`[A-Za-z][A-Za-z0-9_]*(?:\[[\p{L}\p{M}\p{N} _.,!?'-]{1,128}\])?`;
  const statement = new RegExp('^' + node + '(?:\\s*-->\\s*' + node + ')*;?$', 'u');
  const shapes = new Set('svg g defs marker path rect circle ellipse line polyline polygon text tspan title desc'.split(' '));
  const geometry = new Set('x y x1 y1 x2 y2 rx ry r cx cy dx dy width height viewBox d points transform markerWidth markerHeight refX refY orient markerUnits'.split(' '));
  const paint = 'fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-opacity stroke-opacity fill-rule opacity font-family font-size font-weight font-style text-anchor dominant-baseline marker-start marker-mid marker-end'.split(' ');

  function supports(source) {
    const lines = source.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    return lines.length > 1 && lines.length <= 100 && /^(?:graph|flowchart) (?:LR|RL|TD|TB|BT);?$/.test(lines[0]) &&
      lines.slice(1).every(line => statement.test(line));
  }

  // Rebuild geometry and computed SVG presentation. Never serialize Mermaid's live DOM or stylesheet.
  function passive(original) {
    const ids = new Set();
    const references = [];
    function convert(el) {
      if (el.namespaceURI !== ns || !shapes.has(el.localName)) throw Error('Unsupported element: '+el.localName);
      const copy = document.createElementNS(ns, el.localName);
      for (const { name, value } of el.attributes) {
        if (name === 'id') {
          if (!/^[\w.-]+$/.test(value) || ids.has(value)) throw Error('Invalid id');
          ids.add(value);
          copy.setAttribute('id', value);
        } else if (geometry.has(name)) {
          if (!/^[a-zA-Z0-9., +%()\-\s]+$/.test(value)) throw Error('Invalid geometry');
          copy.setAttribute(name, value);
        }
      }
      const css = getComputedStyle(el);
      // Mermaid adds shadow filter definitions even when the diagram never paints with a filter.
      // Refuse applied effects rather than discarding their contribution to the appearance.
      for (const effect of ['filter','clip-path','mask-image']) {
        const used = css.getPropertyValue(effect);
        if (used && used !== 'none') throw Error('Unsupported visual effect: '+el.localName+' '+effect+'='+used);
      }
      for (const prop of paint) {
        if (prop.startsWith('font-') && !['text','tspan'].includes(el.localName)) continue;
        let value = css.getPropertyValue(prop).trim();
        if (!value) continue;
        if (prop === 'font-family' && !['sans-serif','serif','monospace'].includes(value)) throw Error('Unsupported font family: '+value);
        if (prop.startsWith('marker-') && value === 'none') continue;
        if (value.startsWith('url(')) {
          // Engines may compute a same-document marker as an absolute URL.
          const prefix = 'url("' + location.href.split('#')[0] + '#';
          if (value.startsWith(prefix) && value.endsWith('")')) value = 'url(#' + value.slice(prefix.length,-2) + ')';
          const match = /^url\(["']?#([\w.-]+)["']?\)$/.exec(value);
          if (!match) throw Error('Nonlocal paint');
          references.push(match[1]);
          value = 'url(#' + match[1] + ')';
        } else if (!/^[a-zA-Z0-9., %"'()\-]+$/.test(value) || /url\s*\(/i.test(value)) throw Error('Unsupported paint');
        copy.setAttribute(prop, value);
      }
      for (const child of el.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          if (child.localName === 'style') continue;
          if (el.localName === 'defs' && child.localName === 'filter') continue;
          copy.append(convert(child));
        }
        else if (child.nodeType === Node.TEXT_NODE && ['text','tspan','title','desc'].includes(el.localName)) copy.append(child.textContent);
      }
      return copy;
    }
    const root = convert(original);
    if (references.some(ref => !ids.has(ref))) throw Error('Missing internal target');
    const { width: w, height: h } = original.viewBox.baseVal;
    const width = Math.ceil(w), height = Math.ceil(h);
    if (!(width > 0 && height > 0 && width <= 32768 && height <= 32768)) throw Error('Unsupported dimensions');
    root.setAttribute('width', width); root.setAttribute('height', height);
    const svg = new XMLSerializer().serializeToString(root);
    if (svg.length > 1_000_000) throw Error('Too large');
    return { status: 'rendered', svg, width, height };
  }

  async function render(source) {
    if (typeof source !== 'string' || source.length > 8192 || !supports(source)) return {status:'unsupported'};
    const engine = globalThis.mermaid;
    if (!engine) return {status:'unavailable'};
    engine.initialize({startOnLoad:false, securityLevel:'strict', suppressErrorRendering:true,
      htmlLabels:false, flowchart:{htmlLabels:false, useMaxWidth:false}, theme:'default', look:'classic', themeVariables:{dropShadow:'none',useGradient:false},
      themeCSS:'* { filter: none !important; }', fontFamily:'sans-serif'});
    try { await engine.parse(source); } catch { return {status:'invalid'}; }
    try {
      const result = await engine.render('diagram', source);
      // The packaged engine's output is mounted only inside the network-denied frame, to resolve its CSS.
      const doc = new DOMParser().parseFromString(result.svg,'image/svg+xml');
      if (doc.documentElement.namespaceURI !== ns || doc.documentElement.localName !== 'svg') return {status:'unsupported'};
      const original = document.importNode(doc.documentElement, true);
      document.body.append(original);
      return passive(original);
    } catch (error) { console.debug('Mermaid drawing profile:', error.message); return {status:'unsupported'}; }
  }

  function connect(event) {
    if (parent === window || event.source !== parent || event.data !== 'pwo-mermaid' || event.ports.length !== 1) return;
    removeEventListener('message', connect);
    const port = event.ports[0];
    port.onmessage = async ({ data }) => {
      port.onmessage = null;
      try { port.postMessage(await render(data)); }
      catch { port.postMessage({status:'unavailable'}); }
      finally { port.close(); }
    };
    port.postMessage('ready');
  }
  addEventListener('message', connect);
})();
