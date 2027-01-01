import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiFounder } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

const GOALS_KEY = "founder_goals_2027";

export interface FounderGoal {
  id: string;
  pillar:
    | "milestones"
    | "ventures"
    | "engineering"
    | "content"
    | "health_leverage";
  title: string;
  subtitle: string;
  motivation: string;
  done: boolean;
  progress: number; // 0..100
}

export const DEFAULT_2027_GOALS: FounderGoal[] = [
  // Milestones & Rewards
  {
    id: "watch",
    pillar: "milestones",
    title: "Buy an Automatic Watch",
    subtitle: "A timeless marker of discipline, craft, and earned momentum.",
    motivation: "Every second counts. Earn the piece that reminds you how far you built.",
    done: false,
    progress: 0,
  },
  {
    id: "car",
    pillar: "milestones",
    title: "Buy My Car",
    subtitle: "Independence, comfort, and a tangible win for 2027.",
    motivation: "Built from code, clients, and relentless execution.",
    done: false,
    progress: 0,
  },

  // Products & Ventures
  {
    id: "real-estate-product",
    pillar: "ventures",
    title: "Launch Real Estate Product",
    subtitle: "Ship a high-demand product tailored for real estate agencies & builders.",
    motivation: "Stop trading only hours — ship software that sells while you sleep.",
    done: false,
    progress: 0,
  },
  {
    id: "beverage-startup",
    pillar: "ventures",
    title: "Build Beverage Startup",
    subtitle: "Go from idea to brand identity, formulation, and first production run.",
    motivation: "Think bigger than one industry. Real builders create real brands.",
    done: false,
    progress: 0,
  },
  {
    id: "nonudes",
    pillar: "ventures",
    title: "Build Clothing Brand: NoNudes",
    subtitle: "Design, source, and launch the first signature drop under NoNudes.",
    motivation: "Culture, aesthetics, and ownership in one bold brand.",
    done: false,
    progress: 0,
  },
  {
    id: "digital-products",
    pillar: "ventures",
    title: "Create Small Products, eBooks & Digital Assets",
    subtitle: "Launch playbooks, templates, and micro-products on store.sowebuild.in.",
    motivation: "Package what you already know into scalable digital leverage.",
    done: false,
    progress: 0,
  },
  {
    id: "esports-team",
    pillar: "ventures",
    title: "Start an eSports Team",
    subtitle: "Assemble committed players, build identity, and compete seriously.",
    motivation: "Competitive fire sharpens leadership and team building.",
    done: false,
    progress: 0,
  },

  // Engineering Mastery
  {
    id: "master-js",
    pillar: "engineering",
    title: "Master JavaScript",
    subtitle: "Go deep on internals, async patterns, closures, runtime, and performance.",
    motivation: "Strong fundamentals turn hard engineering problems into easy wins.",
    done: false,
    progress: 0,
  },
  {
    id: "master-dsa",
    pillar: "engineering",
    title: "Master DSA",
    subtitle: "Build sharp problem-solving intuition across patterns, trees, graphs, and DP.",
    motivation: "Repetition builds speed. Consistency builds mastery.",
    done: false,
    progress: 0,
  },
  {
    id: "master-cs",
    pillar: "engineering",
    title: "Master Computer Science",
    subtitle: "Strengthen OS, networking, databases, compilers, and system design.",
    motivation: "Become the engineer who truly understands what happens under the hood.",
    done: false,
    progress: 0,
  },

  // Content, Brand & Growth
  {
    id: "content-creation",
    pillar: "content",
    title: "Master Content Creation",
    subtitle: "Create consistently for compiled.om, YouTube livestreams on uncompiled.om, and SoWeBuild.",
    motivation: "Build in public. Attention compounds just like code.",
    done: false,
    progress: 0,
  },
  {
    id: "website-reels",
    pillar: "content",
    title: "Create a Reel for Every Website I Build",
    subtitle: "Turn every shipped client site into a showcase reel that attracts the next client.",
    motivation: "Proof sells faster than any pitch.",
    done: false,
    progress: 0,
  },
  {
    id: "swb-blogs",
    pillar: "content",
    title: "Write Blogs for SoWeBuild",
    subtitle: "Publish sharp, practical engineering & growth blogs on sowebuild.in.",
    motivation: "Every great blog brings organic trust and long-term SEO leverage.",
    done: false,
    progress: 0,
  },
  {
    id: "meta-contacts",
    pillar: "content",
    title: "Build Meta Contacts & Network",
    subtitle: "Grow high-value relationships across founders, marketers, and Meta ecosystems.",
    motivation: "Your network multiplies the speed of every venture you launch.",
    done: false,
    progress: 0,
  },

  // Health & Leverage
  {
    id: "calisthenics",
    pillar: "health_leverage",
    title: "Start Calisthenics",
    subtitle: "Build raw bodyweight strength, mobility, and daily physical discipline.",
    motivation: "A strong body powers a sharp, relentless founder mind.",
    done: false,
    progress: 0,
  },
  {
    id: "human-resources",
    pillar: "health_leverage",
    title: "Use Human Resources & Delegate",
    subtitle: "Hire, trust, and delegate operational work so you stay focused on high-leverage moves.",
    motivation: "Solo hustle starts the engine. Great people build the empire.",
    done: false,
    progress: 0,
  },
];

const saveSchema = z.object({
  goals: z.array(
    z.object({
      id: z.string().min(1),
      pillar: z.enum([
        "milestones",
        "ventures",
        "engineering",
        "content",
        "health_leverage",
      ]),
      title: z.string().trim().min(1).max(160),
      subtitle: z.string().trim().max(300),
      motivation: z.string().trim().max(300),
      done: z.boolean(),
      progress: z.number().min(0).max(100),
    })
  ),
});

export async function GET() {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("crm_settings")
    .select("value")
    .eq("key", GOALS_KEY)
    .maybeSingle();

  const goals = Array.isArray(data?.value) && data.value.length > 0
    ? (data.value as FounderGoal[])
    : DEFAULT_2027_GOALS;

  return NextResponse.json({ goals });
}

export async function PUT(req: NextRequest) {
  const auth = await requireApiFounder();
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid goals payload" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("crm_settings").upsert({
    key: GOALS_KEY,
    value: parsed.data.goals,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, goals: parsed.data.goals });
}
