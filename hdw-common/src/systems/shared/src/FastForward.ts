// SPDX-License-Identifier: GPL-3.0

export interface FastForwardWaypoint {
  index: number;
  ident: string;
  label: string;
  stepAltitude?: number;
  crossed: number[];
  burnKg: number;
  remainingKg: number;
  skippedNm: number;
  savedSeconds: number | null;
  touchdownSeconds: number | null;
}

export interface FastForwardPreview {
  requestId: string;
  planVersion: number;
  waypoints: FastForwardWaypoint[];
  message?: string;
  fuelSampleSeconds?: number;
}

export interface FastForwardRequest {
  requestId: string;
  planVersion: number;
  waypoint: FastForwardWaypoint;
}

export type FastForwardProgress =
  | { stage: 'moving' | 'fuel' }
  | { stage: 'hold'; stableSeconds: number; elapsedSeconds: number };

export interface FastForwardEvents {
  a339x_fast_forward_progress: { requestId: string; progress: FastForwardProgress };
  a339x_fast_forward_preview_request: string;
  a339x_fast_forward_preview: FastForwardPreview;
  a339x_fast_forward_execute: FastForwardRequest;
  a339x_fast_forward_result: { requestId: string; message: string; completed: boolean };
}
