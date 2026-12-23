export interface VerticalDef {
  id?: number;
  slug: string;
  name: string;
  rate: number;
  keywords: string[];
}

export const DEFAULT_VERTICALS: VerticalDef[] = [
  {
    slug: "real-estate",
    name: "Real Estate",
    rate: 10,
    keywords: [
      "real estate",
      "property",
      "builder",
      "developer",
      "broker",
      "realtor",
      "housing",
      "apartment",
      "villa",
      "flat",
    ],
  },
  {
    slug: "clinics-hospitals",
    name: "Clinics & Hospitals",
    rate: 8,
    keywords: [
      "clinic",
      "hospital",
      "doctor",
      "dental",
      "dentist",
      "medical",
      "healthcare",
      "diagnostic",
      "pathology",
      "nursing",
      "ortho",
      "derma",
      "eye",
      "pediatric",
    ],
  },
  {
    slug: "restaurants-cafes",
    name: "Restaurants & Cafes",
    rate: 8,
    keywords: [
      "restaurant",
      "cafe",
      "coffee",
      "bakery",
      "bistro",
      "diner",
      "food",
      "bar",
      "lounge",
      "kitchen",
      "sweet",
      "catering",
    ],
  },
  {
    slug: "hotels-resorts",
    name: "Hotels & Resorts",
    rate: 8,
    keywords: [
      "hotel",
      "resort",
      "lodge",
      "inn",
      "hostel",
      "homestay",
      "villa stay",
      "banquet",
      "hospitality",
    ],
  },
  {
    slug: "coaching-institutes",
    name: "Coaching Classes & Institutes",
    rate: 7,
    keywords: [
      "coaching",
      "institute",
      "academy",
      "classes",
      "tuition",
      "training",
      "school",
      "college",
      "education",
      "neet",
      "jee",
      "upsc",
    ],
  },
  {
    slug: "interior-designers",
    name: "Interior Designers",
    rate: 7,
    keywords: [
      "interior",
      "architect",
      "design studio",
      "modular kitchen",
      "furniture",
      "home decor",
      "renovation",
    ],
  },
  {
    slug: "manufacturers-factories",
    name: "Manufacturers & Factories",
    rate: 7,
    keywords: [
      "manufacturer",
      "factory",
      "industrial",
      "machinery",
      "engineering",
      "fabrication",
      "supplier",
      "exporter",
      "textile",
      "packaging",
      "chemical",
    ],
  },
  {
    slug: "ca-accounting",
    name: "CA & Accounting Firms",
    rate: 7,
    keywords: [
      "chartered accountant",
      "accounting",
      "tax",
      "gst",
      "audit",
      "finance",
      "bookkeeping",
      "wealth",
    ],
  },
  {
    slug: "lawyers-law-firms",
    name: "Lawyers & Law Firms",
    rate: 7,
    keywords: [
      "lawyer",
      "advocate",
      "law firm",
      "legal",
      "attorney",
      "notary",
      "litigation",
    ],
  },
  {
    slug: "salons-spas",
    name: "Salons & Spas",
    rate: 6,
    keywords: [
      "salon",
      "saloon",
      "spa",
      "beauty",
      "parlour",
      "parlor",
      "hair",
      "nail",
      "makeup",
      "grooming",
      "wellness",
      "massage",
    ],
  },
  {
    slug: "gyms-fitness",
    name: "Gyms & Fitness Centres",
    rate: 6,
    keywords: [
      "gym",
      "fitness",
      "yoga",
      "crossfit",
      "pilates",
      "zumba",
      "health club",
      "workout",
      "trainer",
    ],
  },
];

export function matchVerticalSlug(text: string): string | null {
  const haystack = text.toLowerCase();
  for (const v of DEFAULT_VERTICALS) {
    for (const kw of v.keywords) {
      if (haystack.includes(kw.toLowerCase())) {
        return v.slug;
      }
    }
  }
  return null;
}

export function extractCityFromAddress(
  address?: string | null,
  query?: string | null
): string {
  if (address) {
    // Common Indian address pattern: "..., Kharghar, Navi Mumbai, Panvel, Maharashtra 410210"
    const parts = address
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const stateIdx = parts.findIndex((p) =>
        /\b(maharashtra|gujarat|karnataka|delhi|tamil nadu|telangana|rajasthan|uttar pradesh|madhya pradesh|west bengal|punjab|haryana|kerala|goa|bihar|odisha|assam)\b/i.test(
          p
        )
      );
      if (stateIdx >= 1) {
        const cityPart = parts[stateIdx - 1].replace(/\d{6}/g, "").trim();
        if (cityPart.length >= 2 && cityPart.length <= 40) {
          return cityPart;
        }
      }
    }
  }

  if (query) {
    const match = query.match(/\bin\s+([A-Za-z\s]+)$/i);
    if (match?.[1]) {
      const city = match[1].trim();
      if (city.length >= 2 && city.length <= 40) return city;
    }
  }

  return "Unknown";
}
