"use client";

import dynamic from "next/dynamic";
import { ClassicDashboardSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { CurrentDashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { FlowDashboardView } from "@/components/dashboard/flow/dashboard-view";
import { useDisplay } from "@/components/display-provider";
import { designFor } from "@/lib/dashboard-design";

// The other designs, only for viewers who chose one, so nobody else loads them.
const CurrentDashboardView = dynamic(() => import("@/components/dashboard/current-dashboard-view").then((module) => module.CurrentDashboardView), {
  loading: () => <CurrentDashboardSkeleton />,
});
const ClassicDashboardView = dynamic(() => import("@/components/dashboard/classic/dashboard-view").then((module) => module.ClassicDashboardView), {
  loading: () => <ClassicDashboardSkeleton />,
});

/** Overview in the design chosen in Settings, Flow until one is. In that
 *  pane's preview the choice being edited wins over the saved one. */
export function DashboardView(props: DashboardViewProps) {
  const { dashboardOptions } = useDisplay();
  const design = designFor(props.preview?.options ?? dashboardOptions);
  if (design === "flow") return <FlowDashboardView {...props} />;
  if (design === "classic") return <ClassicDashboardView {...props} />;
  return <CurrentDashboardView {...props} bold={design === "bold"} />;
}
