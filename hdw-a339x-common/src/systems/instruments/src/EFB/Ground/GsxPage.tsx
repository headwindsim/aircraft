// SPDX-License-Identifier: GPL-3.0

import React, { useEffect, useRef, useState } from 'react';
import { usePersistentNumberProperty, useSimVar } from '@flybywiresim/fbw-sdk-react';

function useTankAtTarget(tank: string) {
  const [quantity] = useSimVar('FUEL TANK ' + tank + ' QUANTITY', 'gallons', 500);
  const [target] = useSimVar('L:A32NX_FUEL_' + tank.replace(' ', '_') + '_DESIRED', 'number', 500);
  return Math.abs(quantity - target) < 0.001;
}

export const GsxPage = () => {
  const [doors, setDoors] = usePersistentNumberProperty('GSX_DOOR_SYNC', 0);
  const [port, setPort] = usePersistentNumberProperty('GSX_REMOTE_PORT', 8744);
  const [running] = useSimVar('L:FSDT_GSX_COUATL_STARTED', 'number', 1000);
  const [tug] = useSimVar('PUSHBACK ATTACHED', 'bool', 500);
  const [native] = useSimVar('L:A32NX_PUSHBACK_SYSTEM_ENABLED', 'bool', 500);
  const [departure] = useSimVar('L:FSDT_GSX_DEPARTURE_STATE', 'number', 500);
  const [pin] = useSimVar('L:FSDT_GSX_BYPASS_PIN', 'bool', 500);
  const [hose] = useSimVar('L:FSDT_GSX_FUELHOSE_CONNECTED', 'number', 500);
  const fuelAtTarget = [
    useTankAtTarget('LEFT MAIN'),
    useTankAtTarget('RIGHT MAIN'),
    useTankAtTarget('LEFT AUX'),
    useTankAtTarget('RIGHT AUX'),
    useTankAtTarget('CENTER'),
  ].every(Boolean);
  const [connected, setConnected] = useState(false);
  const [editing, setEditing] = useState(false);
  const [digits, setDigits] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const gsxTug = [4, 5, 7].includes(departure) || !!pin;
  const blocked = tug && native && !gsxTug;
  const origin = 'http://127.0.0.1:' + port;

  useEffect(() => {
    if (!running || blocked || editing) return undefined;
    let disposed = false;
    let retry: ReturnType<typeof setTimeout>;
    let ws: WebSocket;
    const probe = () => {
      ws = new WebSocket('ws://127.0.0.1:' + port);
      ws.onmessage = ({ data }) => {
        if (disposed) return;
        try {
          const message = JSON.parse(data);
          if (message.type === 'hello' && message.v === 1) setConnected(true);
        } catch {
          ws.close();
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        retry = setTimeout(probe, 3000);
      };
    };
    probe();
    return () => {
      disposed = true;
      clearTimeout(retry);
      ws.close();
      setConnected(false);
    };
  }, [running, blocked, editing, port]);

  useEffect(() => {
    const field = 'gsxRemoteInput';
    const focus = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'gsx-input-focus') Coherent.trigger('FOCUS_INPUT_FIELD', field, '', '', '', false);
      if (event.data?.type === 'gsx-input-blur') Coherent.trigger('UNFOCUS_INPUT_FIELD', field);
    };
    window.addEventListener('message', focus);
    return () => {
      window.removeEventListener('message', focus);
      Coherent.trigger('UNFOCUS_INPUT_FIELD', field);
    };
  }, [origin, connected]);

  const button = 'rounded-md border border-theme-accent px-3 py-1';
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-bold">
          {gsxTug ? 'GSX departure' : 'GSX Pro'}
          {pin ? ' · Steering disconnected' : ''}
        </span>
        {fuelAtTarget && (
          <span className="text-theme-highlight">
            {hose ? 'Fuel already at target · Complete now if needed' : 'Fuel already at target'}
          </span>
        )}
        <button className={button} onClick={() => setDoors(doors ? 0 : 1)}>
          Automatic doors · {doors ? 'ON' : 'OFF'}
        </button>
        <button
          className={button}
          onClick={() => {
            setDigits('');
            setEditing(!editing);
          }}
        >
          Port {port}
        </button>
      </div>
      {editing ? (
        <div className="mt-8">
          <h2>GSX Remote server port · {digits || port}</h2>
          {'1234567890'.split('').map((d) => (
            <button key={d} className={button} onClick={() => setDigits((digits + d).slice(0, 5))}>
              {d}
            </button>
          ))}
          <button className={button} onClick={() => setDigits('')}>
            Clear
          </button>
          <button className={button} onClick={() => setEditing(false)}>
            Cancel
          </button>
          <button
            className={button}
            disabled={+digits < 1024 || +digits > 65535}
            onClick={() => {
              setPort(+digits);
              setEditing(false);
            }}
          >
            Apply
          </button>
        </div>
      ) : blocked ? (
        <p>Release the flyPad tug before requesting GSX pushback.</p>
      ) : connected ? (
        <iframe title="GSX Pro" ref={frame} src={origin + '/'} style={{ width: '100%', height: '665px', border: 0 }} />
      ) : (
        <div className="mt-8">
          <h2>{running ? 'Waiting for GSX Remote' : 'GSX is offline'}</h2>
          <p>Check that Couatl is running and the port matches GSX. The MSFS toolbar remains available.</p>
        </div>
      )}
    </div>
  );
};
