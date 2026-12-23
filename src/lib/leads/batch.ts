import { getSupabaseAdmin } from "@/lib/supabase/server";
import { BATCH_SIZE } from "@/lib/domain/constants";

export interface BatchFilters {
  city?: string | null;
  vertical_id?: number | null;
  without_website?: boolean;
}

/**
 * Fetches up to 100 eligible leads for a user, prioritized by vertical rate DESC,
 * excluding leads currently locked by anyone or already in another user's active batch.
 */
export async function fillUserBatch(
  userId: string,
  filters: BatchFilters
): Promise<number> {
  const supabase = getSupabaseAdmin();

  // Fetch verticals ordered by rate DESC so we preserve highest priority first
  const { data: verticals } = await supabase
    .from("crm_verticals")
    .select("id, rate")
    .order("rate", { ascending: false });

  const rateMap = new Map<number, number>();
  for (const v of verticals ?? []) {
    rateMap.set(v.id, v.rate);
  }

  // Exclude leads currently in any active batch
  const { data: existingBatches } = await supabase
    .from("crm_user_batches")
    .select("lead_id");
  const reservedSet = new Set((existingBatches ?? []).map((b) => b.lead_id));

  const nowIso = new Date().toISOString();

  let query = supabase
    .from("crm_leads")
    .select("id, vertical_id, rating, reviews")
    .is("locked_by", null)
    .or(
      `status.eq.available,and(status.in.(cooldown_no_resp,cooldown_busy),available_after.lte.${nowIso})`
    )
    .limit(600);

  if (filters.city && filters.city !== "all") {
    query = query.eq("city", filters.city);
  }
  if (filters.vertical_id) {
    query = query.eq("vertical_id", filters.vertical_id);
  }
  if (filters.without_website) {
    query = query.eq("has_website", false);
  }

  const { data: candidates, error } = await query;
  if (error || !candidates) {
    throw new Error(error?.message || "Failed to query lead pool");
  }

  const filtered = candidates
    .filter((c) => !reservedSet.has(c.id))
    .sort((a, b) => {
      const ra = a.vertical_id ? (rateMap.get(a.vertical_id) ?? 0) : 0;
      const rb = b.vertical_id ? (rateMap.get(b.vertical_id) ?? 0) : 0;
      if (rb !== ra) return rb - ra;
      const revDiff = (b.reviews ?? 0) - (a.reviews ?? 0);
      if (revDiff !== 0) return revDiff;
      return Number(b.rating ?? 0) - Number(a.rating ?? 0);
    })
    .slice(0, BATCH_SIZE);

  if (filtered.length === 0) return 0;

  const rows = filtered.map((lead, idx) => ({
    user_id: userId,
    lead_id: lead.id,
    position: idx + 1,
  }));

  const { error: insertErr } = await supabase
    .from("crm_user_batches")
    .upsert(rows, { onConflict: "user_id,lead_id" });

  if (insertErr) {
    throw new Error(`Failed to assign batch: ${insertErr.message}`);
  }

  return rows.length;
}
