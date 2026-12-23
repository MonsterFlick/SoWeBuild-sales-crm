import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizeIndianPhone } from "@/lib/domain/phone";
import { extractCityFromAddress, matchVerticalSlug } from "@/lib/domain/verticals";

const leadRowSchema = z.object({
  place_id: z.string().nullable().optional(),
  name: z.string().trim().min(1),
  description: z.string().nullable().optional(),
  rating: z.number().nullable().optional(),
  reviews: z.number().int().nullable().optional(),
  website: z.string().nullable().optional(),
  phone: z.string().min(6),
  main_category: z.string().nullable().optional(),
  categories: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  workday_timing: z.string().nullable().optional(),
  is_temporarily_closed: z.boolean().optional(),
  is_spending_on_ads: z.boolean().optional(),
  maps_link: z.string().nullable().optional(),
  query: z.string().nullable().optional(),
});

const importSchema = z.object({
  filename: z.string().default("leads-upload"),
  duplicate_mode: z.enum(["skip", "update_metadata_only"]).default("skip"),
  default_city: z.string().trim().optional(),
  default_vertical_id: z.number().int().positive().nullable().optional(),
  log_summary: z.boolean().optional(),
  rows: z.array(leadRowSchema).max(500),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid import batch" },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: verticals } = await supabase
    .from("crm_verticals")
    .select("id, slug");
  const slugToId = new Map((verticals ?? []).map((v) => [v.slug, v.id]));

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let invalid = 0;

  // Normalize incoming rows and deduplicate within this chunk
  const normalizedRows: Array<Record<string, unknown> & { phone_normalized: string; place_id: string | null }> = [];
  const seenPhones = new Set<string>();
  const seenPlaceIds = new Set<string>();

  for (const r of parsed.data.rows) {
    const phoneNorm = normalizeIndianPhone(r.phone);
    if (!phoneNorm) {
      invalid += 1;
      continue;
    }
    const cleanPlaceId = r.place_id?.trim() || null;
    if (seenPhones.has(phoneNorm) || (cleanPlaceId && seenPlaceIds.has(cleanPlaceId))) {
      skipped += 1;
      continue;
    }
    seenPhones.add(phoneNorm);
    if (cleanPlaceId) seenPlaceIds.add(cleanPlaceId);

    const cleanWebsite = r.website?.trim() || null;
    const hasWebsite = Boolean(cleanWebsite && cleanWebsite.toLowerCase() !== "no link");
    const detectedCity =
      r.city?.trim() ||
      parsed.data.default_city ||
      extractCityFromAddress(r.address, r.query);

    const autoSlug = matchVerticalSlug(
      `${r.main_category ?? ""} ${r.categories ?? ""} ${r.query ?? ""} ${r.name}`
    );
    const verticalId =
      parsed.data.default_vertical_id ??
      (autoSlug ? slugToId.get(autoSlug) ?? null : null);

    normalizedRows.push({
      place_id: cleanPlaceId,
      phone_raw: r.phone.trim(),
      phone_normalized: phoneNorm,
      name: r.name.trim(),
      description: r.description?.trim() || null,
      rating:
        r.rating !== null && r.rating !== undefined && Number.isFinite(r.rating)
          ? Math.min(5, Math.max(0, Number(r.rating.toFixed(1))))
          : null,
      reviews:
        r.reviews !== null && r.reviews !== undefined && Number.isFinite(r.reviews)
          ? Math.max(0, Math.round(r.reviews))
          : 0,
      website: hasWebsite ? cleanWebsite : null,
      has_website: hasWebsite,
      main_category: r.main_category?.trim() || null,
      categories: r.categories?.trim() || null,
      address: r.address?.trim() || null,
      city: detectedCity || "Unknown",
      vertical_id: verticalId,
      workday_timing: r.workday_timing?.trim() || null,
      is_temporarily_closed: Boolean(r.is_temporarily_closed),
      is_spending_on_ads: Boolean(r.is_spending_on_ads),
      maps_link: r.maps_link?.trim() || null,
    });
  }

  if (normalizedRows.length > 0) {
    const phones = normalizedRows.map((r) => r.phone_normalized);
    const placeIds = normalizedRows
      .map((r) => r.place_id)
      .filter((x): x is string => Boolean(x));

    const [{ data: existingByPhone }, { data: existingByPlace }] =
      await Promise.all([
        supabase
          .from("crm_leads")
          .select("id, phone_normalized, place_id")
          .in("phone_normalized", phones),
        placeIds.length > 0
          ? supabase
              .from("crm_leads")
              .select("id, phone_normalized, place_id")
              .in("place_id", placeIds)
          : Promise.resolve({ data: [] as Array<{ id: string; phone_normalized: string; place_id: string | null }> }),
      ]);

    const phoneMap = new Map(
      (existingByPhone ?? []).map((e) => [e.phone_normalized, e.id])
    );
    const placeMap = new Map(
      (existingByPlace ?? [])
        .filter((e) => e.place_id)
        .map((e) => [e.place_id as string, e.id])
    );

    const toInsert: Array<Record<string, unknown>> = [];

    for (const row of normalizedRows) {
      const existingId =
        phoneMap.get(row.phone_normalized) ||
        (row.place_id ? placeMap.get(row.place_id) : undefined);

      if (existingId) {
        if (parsed.data.duplicate_mode === "update_metadata_only") {
          // Never overwrite status, retry_count, locked_by, last_called_at, last_remark!
          await supabase
            .from("crm_leads")
            .update({
              name: row.name,
              description: row.description,
              rating: row.rating,
              reviews: row.reviews,
              website: row.website,
              has_website: row.has_website,
              main_category: row.main_category,
              categories: row.categories,
              address: row.address,
              city: row.city,
              vertical_id: row.vertical_id,
              workday_timing: row.workday_timing,
              is_temporarily_closed: row.is_temporarily_closed,
              is_spending_on_ads: row.is_spending_on_ads,
              maps_link: row.maps_link,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingId);
          updated += 1;
        } else {
          skipped += 1;
        }
      } else {
        toInsert.push(row);
      }
    }

    if (toInsert.length > 0) {
      const { error: insertErr } = await supabase
        .from("crm_leads")
        .insert(toInsert);
      if (insertErr) {
        return NextResponse.json(
          { error: `Insert failed: ${insertErr.message}` },
          { status: 500 }
        );
      }
      inserted = toInsert.length;
    }
  }

  if (parsed.data.log_summary) {
    await supabase.from("crm_import_logs").insert({
      admin_id: auth.user.id,
      filename: parsed.data.filename,
      total_rows: parsed.data.rows.length,
      inserted_count: inserted,
      updated_count: updated,
      skipped_count: skipped,
      invalid_count: invalid,
    });
  }

  return NextResponse.json({
    ok: true,
    inserted,
    updated,
    skipped,
    invalid,
  });
}
