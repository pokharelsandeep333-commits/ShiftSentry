"use client";

import dynamic from "next/dynamic";
import { ClassicDashboardView } from "@/components/dashboard/classic/dashboard-view";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { CurrentDashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { FlowDashboardSkeleton } from "@/components/dashboard/flow/dashboard-skeleton";
import { useDisplay } from "@/components/display-provider";
import { designFor } from "@/lib/dashboard-design";

// The other designs, only for viewers who chose one, so nobody else loads them.
const CurrentDashboardView = dynamic(() => import("@/components/dashboard/current-dashboard-view").then((module) => module.CurrentDashboardView), {
  loading: () => <CurrentDashboardSkeleton />,
});
const FlowDashboardView = dynamic(() => import("@/components/dashboard/flow/dashboard-view").then((module) => module.FlowDashboardView), {
  loading: () => <FlowDashboardSkeleton />,
});

/** Overview in the design chosen in Settings, Classic until one is. In that
 *  pane's preview the choice being edited wins over the saved one. */
export function DashboardView(props: DashboardViewProps) {
  const { dashboardOptions } = useDisplay();
  const design = designFor(props.preview?.options ?? dashboardOptions);
  if (design === "classic") return <ClassicDashboardView {...props} />;
  if (design === "flow") return <FlowDashboardView {...props} />;
  return <CurrentDashboardView {...props} bold={design === "bold"} />;
}
