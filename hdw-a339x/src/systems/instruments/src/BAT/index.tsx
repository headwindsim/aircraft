// Copyright (c) 2023-2024 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import './style.scss';
import React from 'react';
import { render } from '@instruments/common/index';
import { useSimVar } from '@flybywiresim/fbw-sdk-react';
import { BatDisplay } from '@flybywiresim/bat';

// Keep all three battery readings refreshed behind the single 235VU meter.
const BatRoot = () => {
  const [selected] = useSimVar('L:A339X_OVHD_ELEC_BAT_SELECTOR', 'Number', 100);
  return (
    <svg className="bat-svg" viewBox="0 0 200 100">
      <g visibility={selected === 0 ? 'visible' : 'hidden'}>
        <BatDisplay batteryNumber={1} x="184" y="69" />
      </g>
      <g visibility={selected === 1 ? 'visible' : 'hidden'}>
        <BatDisplay batteryNumber={2} x="184" y="69" />
      </g>
      <g visibility={selected === 2 ? 'visible' : 'hidden'}>
        <BatDisplay batteryNumber={3} x="184" y="69" />
      </g>
    </svg>
  );
};

render(<BatRoot />);
