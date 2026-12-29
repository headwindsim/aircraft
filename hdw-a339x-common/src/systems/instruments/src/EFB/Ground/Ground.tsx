// @ts-strict-ignore
// Copyright (c) 2023-2024 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import React from 'react';
import { Navbar, t, PageLink, PageRedirect, TabRoutes } from '@flybywiresim/flypad';
import { ServicesPage } from './Pages/Services/ServicesPage';
import { PushbackPage } from './Pages/Pushback/PushbackPage';
import { PayloadPage } from './Pages/Payload/PayloadPage';
import { Fuel } from './Pages/Fuel/Fuel';

import { GsxPage } from './GsxPage';
import { useSimVar } from '@flybywiresim/fbw-sdk-react';

const Pushback = () => {
  const [departure] = useSimVar('L:FSDT_GSX_DEPARTURE_STATE', 'number', 250);
  const [pin] = useSimVar('L:FSDT_GSX_BYPASS_PIN', 'bool', 250);
  const [running] = useSimVar('L:FSDT_GSX_COUATL_STARTED', 'bool', 500);
  return running && (pin || [4, 5, 7].includes(departure)) ? <GsxPage /> : <PushbackPage />;
};

export const Ground = () => {
  const tabs: PageLink[] = [
    { name: 'Services', alias: t('Ground.Services.Title'), component: <ServicesPage /> },
    { name: 'Fuel', alias: t('Ground.Fuel.Title'), component: <Fuel /> },
    { name: 'Payload', alias: t('Ground.Payload.Title'), component: <PayloadPage /> },
    { name: 'Pushback', alias: t('Ground.Pushback.Title'), component: <Pushback /> },
    { name: 'GSX', alias: 'GSX', component: <GsxPage /> },
  ];

  return (
    <div className="transform-gpu">
      <div className="relative mb-4">
        <h1 className="font-bold">{t('Ground.Title')}</h1>
        <Navbar className="absolute right-0 top-0" tabs={tabs} basePath="/ground" />
      </div>
      <PageRedirect basePath="/ground" tabs={tabs} />
      <TabRoutes basePath="/ground" tabs={tabs} />
    </div>
  );
};
