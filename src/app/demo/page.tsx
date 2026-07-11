import { DemoWorkspace } from './demo-workspace';

export const metadata = {
  title: 'Live Workspace | Xai',
  description:
    'The interactive Xai intelligence workspace — sortable pipeline logs, live KPIs, agents, and automations.',
};

/**
 * `/demo` — the full-viewport, interactive "real product" surface the scroll
 * narrative's dashboard teaser routes into. Kept a thin Server Component (for
 * metadata); all interactivity lives in {@link DemoWorkspace}.
 */
export default function DemoPage() {
  return <DemoWorkspace />;
}
