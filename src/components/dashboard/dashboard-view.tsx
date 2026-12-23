"use client";

import dynamic from "next/dynamic";
import { ClassicDashboardView } from "@/components/dashboard/classic/dashboard-view";
import type { DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { CurrentDashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { useDisplay } from "@/components/display-provider";
import { designFor } from "@/lib/dashboard-options";

// Clean and Bold, only for viewers who chose one, so nobody else loads them.
const CurrentDashboardView = dynamic(() => import("@/components/dashboard/current-dashboard-view").then((module) => module.CurrentDashboardView), {
  loading: () => <CurrentDashboardSkeleton />,
});

/** Overview in the design chosen in Settings, Classic until one is. In that
 *  pane's preview the choice being edited wins over the saved one. */
export function DashboardView(props: DashboardViewProps) {
  const { dashboardOptions } = useDisplay();
  const design = designFor(props.preview?.options ?? dashboardOptions);
  return design === "classic" ? <ClassicDashboardView {...props} /> : <CurrentDashboardView {...props} bold={design === "bold"} />;
}
