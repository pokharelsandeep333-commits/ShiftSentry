"use client";

import dynamic from "next/dynamic";
import { ClassicDashboardSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import { useArranging } from "@/components/dashboard/canvas/use-arranging";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { CurrentDashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { FlowDashboardView } from "@/components/dashboard/flow/dashboard-view";
import { useDisplay } from "@/components/display-provider";
import { LatePart } from "@/components/ui/late-part";
import { designFor } from "@/lib/dashboard-design";
import { inOrder, placedCards } from "@/lib/dashboard-layout";

// The other designs, only for viewers who chose one, so nobody else loads them.
const CurrentDashboardView = dynamic(() => import("@/components/dashboard/current-dashboard-view").then((module) => module.CurrentDashboardView), {
  loading: () => <CurrentDashboardSkeleton />,
});
const ClassicDashboardView = dynamic(() => import("@/components/dashboard/classic/dashboard-view").then((module) => module.ClassicDashboardView), {
  loading: () => <ClassicDashboardSkeleton />,
});
// The canvas, only while it is open.
const loadCanvas = () => import("@/components/dashboard/canvas/arrange-overview").then((module) => module.ArrangeOverview);

/** Overview in the design chosen in Settings, Flow until one is. On the
 *  canvas the choices being edited win over the saved ones. */
export function DesignedDashboard(props: DashboardViewProps) {
  const { dashboardOptions } = useDisplay();
  const design = designFor(props.preview?.options ?? dashboardOptions);
  if (design === "flow") return <FlowDashboardView {...props} />;
  if (design === "classic") return <ClassicDashboardView {...props} />;
  return <CurrentDashboardView {...props} bold={design === "bold"} />;
}

/** The Overview, or the canvas that arranges it (`/#arrange`, from Settings > Dashboard). The demo has nowhere to save. */
export function DashboardView(props: DashboardViewProps) {
  const { cards, dashboardOptions } = useDisplay();
  const arranging = useArranging() && !props.data.isDemo;
  if (!arranging) return <DesignedDashboard {...props} />;
  const { layout } = dashboardOptions;
  const items = layout && Object.keys(layout).length > 0 ? inOrder(placedCards(layout, cards)) : null;
  return <LatePart load={loadCanvas} failed="The canvas didn't load." waiting={<DesignedDashboard {...props} />}>
    {(ArrangeOverview) => <ArrangeOverview {...props} initial={{ cards, items, options: dashboardOptions }} />}
  </LatePart>;
}
