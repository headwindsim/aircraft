// SPDX-License-Identifier: GPL-3.0

// The A330 pedestal has one set of controls for both displays. Only range, geometry,
// TERR selection and WX/TERR brightness belong to the individual EFIS.
export interface RadarView {
  arc: boolean;
  range: number;
  rotation: number;
  lat: number;
  lon: number;
}

const DEG = Math.PI / 180;
const SCAN_ARC = 180 * DEG;
const GAIN_DB = [-15, -12, -9, -6, -3, 0, 4, 8, 12, 16];
const COLORS = [0, 0xff00c000, 0xff00ffff, 0xff0000ff]; // Packed ABGR, clear/green/yellow/red.

export function rainRates(db: number): number[] {
  // Display gain only. Apply the dB offset to reflectivity (Z proportional to R^1.6).
  // CAL uses the simulator SDK's mm/h breakpoints. The last color is the overflow bin.
  const scale = 10 ** (-db / 16);
  return [0.5 * scale, 2.75 * scale, 12.5 * scale, 12.5 * scale];
}

export function automaticTilt(altitudeFeet: number): number {
  // Single stabilized beam approximation, shared across ranges. Aim toward the
  // precipitation layer at ~40 NM, bounded to avoid extreme near-field tilt.
  const angle = Math.atan2(12000 - altitudeFeet, 40 * 6076) / DEG;
  return Math.round(Math.max(-5, Math.min(2, angle)) * 2) / 2;
}

interface Scan {
  position: LatLong;
  radius: number;
  tilt: number;
  gain: number;
}

// Integrate across bearing only. The 80 NM scan sometimes contains isolated bright or
// empty spokes in the outer half. Use the same native texture and the same range for
// every sample. Coherent GT cannot read the map pixels back through getImageData().
class OuterBeam {
  private readonly layer = document.createElement('div');
  private readonly samples: HTMLImageElement[] = [];

  constructor(image: HTMLImageElement) {
    const root = this.layer;
    root.style.position = 'absolute';
    root.style.pointerEvents = 'none';

    // The original centred image is sample one. Each opaque-backed layer contributes
    // 1/n to the running mean, including the clear parts between cells.
    for (const offset of [-0.5, 0.5, -1, 1, -1.5, 1.5]) {
      const sample = this.addImage(root);
      sample.style.backgroundColor = 'black';
      sample.style.transform = `rotate(${offset}deg)`;
      sample.style.opacity = String(1 / (this.samples.length + 1));
    }

    // Restore the unfiltered centre at exactly 1:1 scale inside the half-range ring.
    const centre = document.createElement('div');
    centre.style.cssText = 'position:absolute;left:25%;top:25%;width:50%;height:50%;overflow:hidden;border-radius:50%;';
    root.appendChild(centre);
    const original = this.addImage(centre);
    original.style.cssText = 'position:absolute;left:-50%;top:-50%;width:200%;height:200%;background-color:black;';
    image.parentElement!.appendChild(root);
    this.setSource(image.getAttribute('src'));
  }

  private addImage(parent: HTMLElement) {
    const img = document.createElement('img');
    img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;';
    this.samples.push(img);
    parent.appendChild(img);
    return img;
  }

  public setSource(url: string | null) {
    this.layer.style.visibility = url ? 'visible' : 'hidden';
    for (const img of this.samples) {
      if (url) {
        img.src = url;
      } else {
        img.removeAttribute('src');
      }
    }
  }

  public align(style: CSSStyleDeclaration) {
    const target = this.layer.style;
    target.width = style.width;
    target.height = style.height;
    target.top = style.top;
    target.left = style.left;
    target.transform = style.transform;
  }

  public remove() {
    this.layer.remove();
  }
}

/** One native horizontal radar map per ND. The pinned aircraft SDK predates PBH and stabilization. */
export class WeatherRadar {
  private readonly side: 'L' | 'R';
  private readonly id: string;
  private readonly image: HTMLImageElement;
  private listener?: ViewListener.ViewListener;
  private ready = false;
  private destroyed = false;
  private uid?: number;
  private scan?: Scan;
  private applied?: Scan;
  private outerBeam?: OuterBeam;

  constructor(side: 'L' | 'R', image: HTMLImageElement) {
    this.side = side;
    this.id = `A339X-WXR-${side}`;
    this.image = image;
    window.addEventListener('OnDestroy', this.destroy);
  }

  private readonly onBound = (binder: { friendlyName: string }, uid: number) => {
    if (binder.friendlyName !== this.id || !this.scan || this.uid === uid) {
      return;
    }

    // A resolution change can itself cause a new binding. Do not send it again on rebind.
    const initial = this.uid === undefined;
    this.uid = uid;
    this.applied = undefined;
    this.clearImage();
    Coherent.call('SHOW_MAP', uid, true);
    if (initial) {
      Coherent.call('SET_MAP_RESOLUTION', uid, 1024, 1024);
    }
    Coherent.call('SET_MAP_HEIGHT_COLORS', uid, [0, 0]);
    Coherent.call('SET_MAP_ALTITUDE_RANGE', uid, 0, 30000);
    Coherent.call('SET_MAP_CLEAR_COLOR', uid, 0);
    Coherent.call('SHOW_MAP_ISOLINES', uid, false);
    Coherent.call('SHOW_MAP_WEATHER', uid, 'Horizontal', SCAN_ARC);
    Coherent.call('SET_MAP_WEATHER_RADAR_SCAN_RATE', uid, 12);
    Coherent.call('SET_MAP_WEATHER_RADAR_PITCH_LIMITS', uid, -30 * DEG, 30 * DEG);
    Coherent.call('SET_MAP_WEATHER_RADAR_BANK_LIMITS', uid, -30 * DEG, 30 * DEG);
    Coherent.call('SET_MAP_WEATHER_RADAR_STABILIZATION', uid, true, true);
    this.applyScan(this.scan);
  };

  private readonly onImage = (uid: number, url: string) => {
    if (this.scan && uid === this.uid && url && this.image.getAttribute('src') !== url) {
      this.image.src = url;
      this.outerBeam?.setSource(url);
      this.image.style.visibility = 'visible';
    }
  };

  private clearImage() {
    this.outerBeam?.setSource(null);
    this.image.style.visibility = 'hidden';
    this.image.removeAttribute('src');
  }

  private bind() {
    if (this.ready) {
      this.listener?.trigger('JS_BIND_BINGMAP', this.id, 0);
    } else if (!this.listener) {
      this.listener = RegisterViewListener('JS_LISTENER_MAPS', () => {
        if (this.destroyed) {
          return;
        }
        this.listener?.on('MapBinded', this.onBound);
        this.listener?.on('MapUpdated', this.onImage);
        this.ready = true;
        if (this.scan) {
          this.bind();
        }
      });
    }
  }

  private applyScan(scan: Scan) {
    // Repeat position/radius at 5 Hz. The sim can drop them for several frames after resizing.
    Coherent.call('SET_MAP_PARAMS', this.uid, scan.position, scan.radius);
    if (this.applied?.gain !== scan.gain) {
      Coherent.call('SET_MAP_WEATHER_RADAR_COLORS', this.uid, COLORS, rainRates(scan.gain));
    }
    if (this.applied?.tilt !== scan.tilt) {
      // Positive-up pedestal degrees correspond to positive Coherent PBH radians.
      Coherent.call('SET_MAP_WEATHER_RADAR_PBH', this.uid, scan.tilt * DEG, 0, 0);
    }
    this.applied = scan;
  }

  /** Return the three lines for the existing terrain legend area. */
  public update(view?: RadarView): string[] {
    const sys = SimVar.GetSimVarValue('L:XMLVAR_A320_WeatherRadar_Sys', 'number');
    if (
      this.destroyed ||
      !view ||
      !(view.range > 0) ||
      (sys !== 0 && sys !== 2) ||
      SimVar.GetSimVarValue(`L:A32NX_EFIS_TERR_${this.side}_ACTIVE`, 'bool')
    ) {
      this.stop();
      return [];
    }

    const mode = SimVar.GetSimVarValue('L:XMLVAR_A320_WeatherRadar_Mode', 'number');
    if (mode !== 0 && mode !== 1) {
      this.stop();
      return mode === 2 || mode === 3 ? [mode === 2 ? 'TURB' : 'MAP', 'INOP'] : [];
    }

    const auto = SimVar.GetSimVarValue('L:A32NX_RADAR_MULTISCAN_AUTO', 'bool');
    const tilt = auto
      ? automaticTilt(SimVar.GetSimVarValue('PLANE ALTITUDE', 'feet'))
      : Math.max(-15, Math.min(15, SimVar.GetSimVarValue('L:A339X_WXR_TILT_DEG', 'number')));
    const detent = Math.round(SimVar.GetSimVarValue('L:A339X_WXR_GAIN_DETENT', 'number'));
    const gain = GAIN_DB[Math.max(0, Math.min(9, detent + 5))];
    const brightness = SimVar.GetSimVarValue(`LIGHT POTENTIOMETER:${this.side === 'L' ? 94 : 95}`, 'percent over 100');

    // Same geometry as ArcModePage and RoseNavPage. Horizontal maps are already heading-up.
    const pixels = view.arc ? 498 : 250;
    const style = this.image.style;
    style.width = style.height = `${2 * pixels}px`;
    style.left = `${384 - pixels}px`;
    style.top = `${(view.arc ? 626 : 384) - pixels}px`;
    style.transform = `rotate(${view.rotation}deg)`;
    const radiusNM = view.range * (view.arc ? 1 : 0.5);
    const filter = radiusNM === 80 && !SimVar.GetSimVarValue(`L:A339X_WXR_RAW_${this.side}`, 'bool');
    if (filter && !this.outerBeam) {
      this.outerBeam = new OuterBeam(this.image);
    } else if (!filter && this.outerBeam) {
      this.outerBeam.remove();
      this.outerBeam = undefined;
    }
    this.outerBeam?.align(style);
    // Dim the complete weather layer once, after combining the samples.
    this.image.parentElement!.style.opacity = String(Math.max(0, Math.min(1, brightness)));

    const active = !!this.scan;
    this.scan = {
      position: new LatLong(view.lat, view.lon),
      radius: radiusNM * 1852,
      tilt,
      gain,
    };
    if (!active) {
      this.bind();
    } else if (this.uid !== undefined) {
      this.applyScan(this.scan);
    }

    const gainText = gain === 0 ? 'CAL' : `G${gain > 0 ? '+' : ''}${gain}`;
    const source = this.image.getAttribute('src') ? `WX ${sys === 0 ? 1 : 2}` : 'WX WAIT';
    // WX+T can display the precipitation channel only.
    return [
      mode === 1 && source !== 'WX WAIT' ? 'WX T INOP' : source,
      `${auto ? 'A' : 'M'} ${tilt >= 0 ? '+' : ''}${tilt.toFixed(1)}°`,
      gainText,
    ];
  }

  private stop() {
    if (!this.scan) {
      return;
    }
    this.scan = undefined;
    this.applied = undefined;
    this.uid = undefined;
    this.outerBeam?.remove();
    this.outerBeam = undefined;
    this.clearImage();
    if (this.ready) {
      this.listener?.trigger('JS_UNBIND_BINGMAP', this.id);
    }
  }

  public readonly destroy = () => {
    this.destroyed = true;
    this.stop();
    this.listener?.off('MapBinded', this.onBound);
    this.listener?.off('MapUpdated', this.onImage);
    window.removeEventListener('OnDestroy', this.destroy);
  };
}
