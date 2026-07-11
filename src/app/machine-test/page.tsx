import type { Metadata } from 'next';
import { EnergyVesselFlow } from './energy-vessel-flow';

export const metadata: Metadata = {
  title: 'Machine Test — Energy Vessel | Xai',
  description:
    'A/B test route: the full Insight Flow sequence with the crystalline "energy vessel" machine variant in place of the production hex-prism module.',
};

/**
 * `/machine-test` — a full copy of the production Insight Flow sequence
 * (identical particle field, wave finale, captions, dashboard) with only the
 * machine swapped for a new "energy vessel" design: a tall, faceted,
 * semi-translucent crystalline form rather than a physical titanium/glass
 * module. See {@link "./energy-vessel-scene"}'s `buildMachine()` for the
 * geometry/material rework; every other method there is byte-identical to
 * the production `InsightFlowScene`.
 */
export default function MachineTestPage() {
  return <EnergyVesselFlow />;
}
