import { NextResponse } from "next/server";
import { getSignedInProfile } from "@/lib/auth";
import { jobFormValues } from "@/lib/form-values";
import { JOB_PAY_COLUMNS } from "@/lib/pay-period";
import { createRateLimiter } from "@/lib/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resourceIdSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const allowRead = createRateLimiter({ limit: 30, windowMs: 60_000 });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One job's saved details as its form holds them, for the same reason as `/settings/values`. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await getSignedInProfile();
  if (!profile || profile.disabled_at || profile.deletion_pending_at) return json({ status: "unavailable" }, 401);
  if (!allowRead(profile.id)) return json({ status: "busy" }, 429);
  const id = resourceIdSchema.safeParse((await params).id);
  if (!id.success) return json({ status: "not_found" }, 404);
  const supabase = await createServerSupabaseClient();
  const { data: job, error } = await supabase.from("jobs").select(`name,color,hourly_rate_cents,tax_rate_basis_points,weekly_limit_minutes,usual_unpaid_break_minutes,${JOB_PAY_COLUMNS}`).eq("id", id.data).eq("user_id", profile.id).maybeSingle();
  if (error) return json({ status: "unavailable" }, 500);
  return job ? json({ status: "ok", values: jobFormValues(job) }) : json({ status: "not_found" }, 404);
}
