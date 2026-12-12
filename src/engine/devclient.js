// Development-mode link to tools/server.mjs. Does nothing when the game is served
// any other way (stable server, plain http.server, a website host...).
export function startDevClient({ assets, onDev }) {
  fetch('__dev/status', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(status => {
      if (!status || status.mode !== 'dev') return;
      badge();
      onDev?.();
      const es = new EventSource('__dev/events');
      es.onmessage = async e => {
        const m = JSON.parse(e.data);
        if (m.type === 'reload') location.reload();
        else if (m.type === 'asset') {
          toast(`Loading new ${m.name}…`, 0);
          try {
            const used = await assets.hotReload(m.name, m.version);
            toast(used ? `✓ ${m.name} updated live` : `${m.name}.glb exported (not used in the game yet)`, 2500);
          } catch (err) { toast(`Could not load ${m.name}: ${err.message}`, 8000, true); }
        } else if (m.type === 'build') {
          if (m.state === 'start') toast(`Blender is building ${m.asset}…`, 0);
          else if (m.state === 'done') toast(`Blender finished ${m.asset} (${m.secs}s)`, 2000);
          else toast(`Blender build failed: ${m.asset}\n\n${m.log || ''}`, 12000, true);
        }
      };
      es.onerror = () => toast('Dev server disconnected — is the server window still open?', 4000, true);
    })
    .catch(() => {});
}

let el, timer;
function toast(text, ms = 2500, error = false) {
  if (!el) {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:10;max-width:440px;white-space:pre-wrap;' +
      'font:12px/1.5 Consolas,monospace;padding:10px 14px;border-radius:4px;pointer-events:none;transition:opacity .3s';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.background = error ? 'rgba(90,10,14,.92)' : 'rgba(10,14,18,.88)';
  el.style.border = `1px solid ${error ? '#ff5a5a' : '#c8b66f'}`;
  el.style.color = error ? '#ffd9d9' : '#f1e9cf';
  el.style.opacity = '1';
  clearTimeout(timer);
  if (ms) timer = setTimeout(() => (el.style.opacity = '0'), ms);
}

function badge() {
  const b = document.createElement('div');
  b.textContent = 'DEV · live assets';
  b.style.cssText = 'position:fixed;top:8px;right:10px;z-index:10;font:10px Consolas,monospace;letter-spacing:1px;' +
    'color:#c8b66f;opacity:.6;pointer-events:none';
  document.body.appendChild(b);
}
