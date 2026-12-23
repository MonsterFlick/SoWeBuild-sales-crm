import { NextRequest, NextResponse } from "next/server";
import { isAdminOrFounder, requireApiUser } from "@/lib/auth/session";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase/server";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg"]);

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.error) return auth.error;

  if (auth.user.profile_locked && !isAdminOrFounder(auth.user.role)) {
    return NextResponse.json(
      { error: "Profile is locked. Ask Admin to unlock if you need to update KYC." },
      { status: 403 }
    );
  }

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid upload payload" }, { status: 400 });
  }

  const side = String(formData.get("side") || "front");
  if (side !== "front" && side !== "back") {
    return NextResponse.json({ error: "Side must be front or back" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach a PNG or JPEG file" }, { status: 400 });
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Only PNG and JPEG images are allowed for Aadhaar upload." },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "File must be 5 MB or smaller." },
      { status: 400 }
    );
  }

  const ext = file.type === "image/png" ? "png" : "jpg";
  const path = `${auth.user.id}/aadhaar_${side}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());

  const supabase = getSupabaseAdmin();
  const { error: uploadErr } = await supabase.storage
    .from(KYC_BUCKET)
    .upload(path, bytes, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const col = side === "front" ? "aadhaar_front_path" : "aadhaar_back_path";
  await supabase
    .from("crm_users")
    .update({ [col]: path, updated_at: new Date().toISOString() })
    .eq("id", auth.user.id);

  const { data: signed } = await supabase.storage
    .from(KYC_BUCKET)
    .createSignedUrl(path, 300);

  return NextResponse.json({
    ok: true,
    side,
    signed_url: signed?.signedUrl ?? null,
  });
}
