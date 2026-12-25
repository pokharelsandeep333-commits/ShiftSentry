export const metadata = { title: "Public site design | ShiftSentry" };

import { DesignView } from "@/components/admin/design-view";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_DESIGN, PUBLIC_DESIGNS } from "@/lib/public-design-memory";

export const dynamic = "force-dynamic";

export default async function PublicDesignPage() {
  await requireAdmin();
  // The saved choice itself, not the copy the public pages keep in memory.
  const settings = await prisma.siteSettings.findUnique({ where: { id: true }, select: { publicDesign: true } });
  return <DesignView live={PUBLIC_DESIGNS.find((design) => design === settings?.publicDesign) ?? DEFAULT_DESIGN} />;
}
