// SPDX-License-Identifier: GPL-3.0

import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  FastForwardEvents,
  FastForwardPreview,
  FastForwardProgress,
  FastForwardWaypoint,
} from '../../../../shared/src/FastForward';
import { useEventBus } from '../Efb';

const formatFuel = (kg: number) => `${Math.round(kg).toLocaleString()} kg`;

const formatDuration = (seconds: number | null) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return 'Unavailable';
  }
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours} h ${minutes} min` : `${minutes} min ${total % 60} s`;
};

export const FastForwardPage = () => {
  const bus = useEventBus();
  const [preview, setPreview] = useState<FastForwardPreview>();
  const [selection, setSelection] = useState('');
  const [message, setMessage] = useState('Loading the active MCDU route…');
  const [pending, setPending] = useState<string>();
  const pendingRequest = useRef<string>();
  const [refresh, setRefresh] = useState(0);

  const [page, setPage] = useState(0);
  const route = useRef<number>();
  const [target, setTarget] = useState<FastForwardWaypoint>();
  const [progress, setProgress] = useState<FastForwardProgress>();
  const [completed, setCompleted] = useState('');

  useEffect(() => {
    const requestId = `${Date.now()}-${Math.random()}`;
    let expired = false;
    const timeout = window.setTimeout(() => {
      expired = true;
      if (!pendingRequest.current) {
        setPreview(undefined);
        setSelection('');
        setMessage('The MCDU route is unavailable.');
      }
    }, 4000);
    const subscriber = bus.getSubscriber<FastForwardEvents>();
    const subscription = subscriber.on('a339x_fast_forward_preview').handle((data) => {
      if (!expired && !pendingRequest.current && data.requestId === requestId) {
        expired = true;
        if (route.current !== data.planVersion) {
          route.current = data.planVersion;
          setPage(0);
          setSelection('');
        }
        window.clearTimeout(timeout);
        setPreview(data);
        setMessage(data.message ?? '');
      }
    });
    bus.getPublisher<FastForwardEvents>().pub('a339x_fast_forward_preview_request', requestId, true, false);
    return () => {
      window.clearTimeout(timeout);
      subscription.destroy();
    };
  }, [bus, refresh]);

  useEffect(() => {
    const subscriber = bus.getSubscriber<FastForwardEvents>();
    const updates = subscriber.on('a339x_fast_forward_progress').handle(({ requestId, progress: next }) => {
      if (requestId === pendingRequest.current) setProgress(next);
    });
    const subscription = subscriber.on('a339x_fast_forward_result').handle((result) => {
      if (result.requestId === pendingRequest.current) {
        pendingRequest.current = undefined;
        setPending(undefined);
        setTarget(undefined);
        setProgress(undefined);
        if (result.completed) {
          route.current = undefined;
          setSelection('');
          setPage(0);
          setCompleted(result.message);
          setMessage('Updating the route from the new position…');
          setRefresh((value) => value + 1);
        } else {
          setMessage(result.message);
        }
      }
    });
    return () => {
      updates.destroy();
      subscription.destroy();
    };
  }, [bus]);

  useEffect(() => {
    if (!pending) {
      return;
    }
    const timeout = window.setTimeout(() => {
      pendingRequest.current = undefined;
      setPending(undefined);
      setTarget(undefined);
      setProgress(undefined);
      setMessage('Fast Forward did not report a result. Check aircraft position and fuel before retrying.');
    }, 95000); // Allow for position and fuel acknowledgements before the 60 s hold check.
    return () => window.clearTimeout(timeout);
  }, [pending]);

  useEffect(() => {
    if (pending || (!preview && !completed)) return undefined;
    const waiting = preview?.fuelSampleSeconds !== undefined || (completed && (!preview || preview.planVersion === -1));
    const timer = window.setTimeout(
      () => {
        if (!pendingRequest.current) setRefresh((value) => value + 1);
      },
      waiting ? 2000 : 15000,
    );
    return () => window.clearTimeout(timer);
  }, [preview, pending, completed]);

  useEffect(() => {
    if (!completed || !preview?.waypoints.length) return undefined;
    const timer = window.setTimeout(() => setCompleted(''), 6000);
    return () => window.clearTimeout(timer);
  }, [completed, preview?.waypoints.length]);

  const options = preview?.waypoints ?? [];
  const rowsPerColumn = 6;
  const pageSize = rowsPerColumn * 2;
  const pageCount = Math.ceil(options.length / pageSize);
  const keyFor = (index: number, ident: string) => `${index}:${ident}`;
  useEffect(() => {
    if (page >= pageCount && page > 0) setPage(Math.max(0, pageCount - 1));
    if (selection && !options.some((row) => keyFor(row.index, row.ident) === selection)) setSelection('');
  }, [preview, page, selection]);
  const visible = options.slice(page * pageSize, (page + 1) * pageSize);
  const columns = [visible.slice(0, rowsPerColumn), visible.slice(rowsPerColumn)].filter((column) => column.length > 0);
  const changePage = (next: number) => {
    setSelection('');
    setPage(next);
  };
  const waypoint = visible.find(({ index, ident }) => keyFor(index, ident) === selection);

  const execute = () => {
    if (!preview || !waypoint || pendingRequest.current) {
      return;
    }
    pendingRequest.current = preview.requestId;
    setPending(preview.requestId);
    setPreview(undefined);
    setSelection('');
    setTarget(waypoint);
    setCompleted('');
    setProgress(undefined);
    setMessage('');
    bus
      .getPublisher<FastForwardEvents>()
      .pub(
        'a339x_fast_forward_execute',
        { requestId: preview.requestId, planVersion: preview.planVersion, waypoint },
        true,
        false,
      );
  };

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h1 className="font-bold">Fast Forward</h1>
        <Link to="/navigation/navigraph" className="text-theme-highlight">
          Charts
        </Link>
      </header>
      {target && pending && (
        <div className="space-y-3 rounded border border-theme-accent p-4" role="status">
          <h2 className="text-2xl font-bold text-theme-highlight">
            {target.label}
            {target.stepAltitude ? ` · FL${target.stepAltitude / 100}` : ''}
          </h2>
          {!progress && <p>Checking the route and fuel estimate…</p>}
          {progress?.stage === 'moving' && <p>Moving the aircraft and checking position and altitude…</p>}
          {progress?.stage === 'fuel' && <p>Position confirmed. Verifying fuel on board…</p>}
          {progress?.stage === 'hold' && (
            <>
              <p>Position and fuel confirmed. Checking level flight.</p>
              <div className="flex justify-between font-bold">
                <span>Stable for {progress.stableSeconds} of 8 s</span>
                <span>{progress.elapsedSeconds} s elapsed · 60 s limit</span>
              </div>
              <div className="h-2 rounded bg-theme-accent">
                <div
                  className="h-2 rounded bg-theme-highlight"
                  style={{ width: `${progress.stableSeconds * 12.5}%` }}
                />
              </div>
              <p>Checking altitude, vertical speed, Mach, managed NAV, autopilot and autothrust at 1×.</p>
              <p>The 8-second count restarts if any check drops out.</p>
            </>
          )}
        </div>
      )}
      {completed && !waypoint && (
        <p className="font-bold text-theme-highlight" role="status">
          {options.length > 0 ? 'Fast Forward complete. Ready for another jump.' : completed}
        </p>
      )}
      {columns.length > 0 && (
        <div className="space-y-2">
          {pageCount > 1 && (
            <div className="flex items-center justify-between">
              <button
                type="button"
                className="rounded border border-theme-accent px-4 py-2 disabled:opacity-50"
                disabled={page === 0}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {pageCount}
              </span>
              <button
                type="button"
                className="rounded border border-theme-accent px-4 py-2 disabled:opacity-50"
                disabled={page + 1 >= pageCount}
                onClick={() => changePage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
          <div className={columns.length === 2 ? 'grid grid-cols-2 gap-4' : ''}>
            {columns.map((column) => (
              <div key={column[0].index} className="space-y-2">
                <div className="grid grid-cols-3 px-4 font-bold">
                  <span>Waypoint</span>
                  <span className="text-right">Time saved</span>
                  <span className="text-right">NM skipped</span>
                </div>
                <div className="space-y-2">
                  {column.map(({ index, ident, label, savedSeconds, skippedNm }) => (
                    <button
                      type="button"
                      key={index}
                      className={`block w-full rounded border border-theme-accent px-4 py-2 text-right ${selection === keyFor(index, ident) ? 'bg-theme-highlight text-theme-body' : ''}`}
                      aria-pressed={selection === keyFor(index, ident)}
                      disabled={!!pending}
                      onClick={() => setSelection(keyFor(index, ident))}
                    >
                      {/* Coherent stacks grid children on native buttons. Keep the grid inside the button. */}
                      <span className="grid w-full grid-cols-3 whitespace-nowrap">
                        <span className="text-left">{label}</span>
                        <span>{formatDuration(savedSeconds)}</span>
                        <span>{skippedNm.toFixed(1)} NM</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {waypoint && (
        <div role="group" aria-label="Fast Forward estimates" className="grid grid-cols-2">
          {[
            ['Time saved', formatDuration(waypoint.savedSeconds)],
            ['Fuel burn', formatFuel(waypoint.burnKg)],
            ['Time to touchdown after jump', formatDuration(waypoint.touchdownSeconds)],
            ['Fuel remaining', formatFuel(waypoint.remainingKg)],
          ].map(([title, value]) => (
            <div key={title} className="border border-theme-accent p-2">
              <p>{title}</p>
              <p className="mt-2 text-2xl font-bold text-theme-highlight">{value}</p>
            </div>
          ))}
        </div>
      )}
      {waypoint?.stepAltitude && (
        <p>Includes {waypoint.crossed.map((feet) => `FL${feet / 100}`).join(' → ')} in the fuel and time estimates.</p>
      )}
      {preview?.fuelSampleSeconds !== undefined && (
        <div className="space-y-2 rounded border border-theme-accent p-4" role="status">
          <p className="font-bold">Measuring cruise fuel flow · {preview.fuelSampleSeconds} s sampled</p>
          <div className="h-2 rounded bg-theme-accent">
            <div
              className="h-2 rounded bg-theme-highlight"
              style={{ width: `${Math.min(100, (preview.fuelSampleSeconds / 30) * 100)}%` }}
            />
          </div>
          <p>At least 30 seconds of consistent fuel flow are required. Turns or speed changes can extend the wait.</p>
          <p>The waypoint list will update automatically.</p>
        </div>
      )}
      {!pending && (
        <div className="flex gap-4">
          <button
            type="button"
            className="rounded border border-theme-accent px-4 py-2 disabled:opacity-50"
            disabled={!waypoint || !!pending}
            onClick={execute}
          >
            {waypoint
              ? `Fast Forward to ${waypoint.label}${waypoint.stepAltitude ? ` at FL${waypoint.stepAltitude / 100}` : ''}`
              : 'Fast Forward'}
          </button>
          <button
            type="button"
            className="rounded border border-theme-accent px-4 py-2 disabled:opacity-50"
            disabled={!!pending}
            onClick={() => {
              setPreview(undefined);
              setSelection('');
              setCompleted('');
              setMessage('Loading the active MCDU route…');
              setPage(0);
              setRefresh((value) => value + 1);
            }}
          >
            Refresh route
          </button>
        </div>
      )}
      {preview?.fuelSampleSeconds === undefined && message && <p role="status">{message}</p>}
    </section>
  );
};
