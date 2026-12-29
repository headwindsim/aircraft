// SPDX-License-Identifier: GPL-3.0

/** Only advance the live GSX menu through the two explicitly identified fuel choices. */
export function zeroUpliftChoice(entries: string[], disabled: boolean[], confirm: boolean, title: string): number {
  // GSX 4.0.23 uses this generic title for every service, only after our own fuel pick.
  if (
    confirm &&
    !/^refuell?ing\b/i.test(title) &&
    !(title === 'Service in progress' && entries.join('|') === 'Complete now|Abort service|Back')
  )
    return -1;
  const matches = entries
    .map((label, index) => {
      const clean = label.trim().replace(/\s+/g, ' ');
      const valid = confirm
        ? /^complete now[.!]?$/i.test(clean)
        : /^refuelling\b|^refueling\b/i.test(clean) &&
          /(?:^|[\s:(])0(?:[.,]0+)?\s*(?:kgs?|lbs?)\s+loaded\b/i.test(clean);
      return valid && !disabled[index] ? index : -1;
    })
    .filter((index) => index >= 0);
  return matches.length === 1 ? matches[0] : -1;
}

/** One short, non-exclusive GSX Remote API session. No retry or queued picks on reconnect. */
export function completeZeroUplift(stillValid: () => boolean, port: number): () => void {
  let socket: WebSocket;
  try {
    socket = new WebSocket(`ws://127.0.0.1:${port}`);
  } catch {
    return () => {};
  }
  let phase: 'connecting' | 'home' | 'fuel' | 'done' = 'connecting';
  let fuelPickTime = 0;
  let allowGeneric = false;
  const checkService = (services: { id: string; state: string; statusText?: string }[]) => {
    allowGeneric =
      services.some((s) => s.id === 'Refueling' && /^waiting for fuel quantity to change/i.test(s.statusText ?? '')) &&
      !services.some((s) => s.id !== 'Refueling' && ['requested', 'performing', 'completing'].includes(s.state));
    return services.some((s) => s.id === 'Refueling' && s.state === 'performing');
  };
  const cancel = () => {
    phase = 'done';
    clearTimeout(timeout);
    socket.close();
  };
  const timeout = setTimeout(cancel, 8000);
  const send = (verb: string, args: object = {}) =>
    socket.send(JSON.stringify({ type: 'command', id: phase, verb, args }));
  socket.onerror = cancel;
  socket.onclose = () => clearTimeout(timeout);
  socket.onmessage = ({ data }) => {
    if (phase === 'done') return;
    try {
      const msg = JSON.parse(data);
      if (!stillValid() || msg.gsxRunning === false || (msg.type === 'result' && !msg.ok)) return cancel();
      if (
        msg.type === 'patch' &&
        ((msg.path === '/services' && !checkService(msg.value)) ||
          (['/prompt', '/search'].includes(msg.path) && msg.value?.active))
      )
        return cancel();
      if (msg.type === 'hello' && msg.gsxRunning && msg.v === 1) {
        socket.send(JSON.stringify({ type: 'subscribe', channels: ['state'] }));
      } else if (msg.type === 'snapshot' && phase === 'connecting') {
        // Leave an existing pilot prompt or another service's submenu alone.
        if (msg.prompt?.active || msg.search?.active || !checkService(msg.services ?? [])) return cancel();
        if (msg.menu?.entries?.length && !msg.menu.entries.some((e: string) => /^refuell?ing\b/i.test(e)))
          return cancel();
        phase = 'home';
        if (!msg.menu?.entries?.length) {
          send('menu.open');
          return;
        }
      } else if (msg.type !== 'patch' || msg.path !== '/menu') {
        return;
      }
      const menu = msg.type === 'snapshot' ? msg.menu : msg.value;
      if (!menu?.entries?.length || phase === 'connecting') return;
      if (
        phase === 'fuel' &&
        (Date.now() - fuelPickTime > 2000 || (menu.title === 'Service in progress' && !allowGeneric))
      )
        return cancel();
      const index = zeroUpliftChoice(
        menu.entries,
        menu.disabled ?? [],
        phase === 'fuel',
        menu.title || menu.header || '',
      );
      if (index < 0) return cancel();
      send('menu.pick', { index });
      if (phase === 'fuel') cancel();
      else {
        fuelPickTime = Date.now();
        phase = 'fuel';
      }
    } catch {
      cancel();
    }
  };
  return cancel;
}
