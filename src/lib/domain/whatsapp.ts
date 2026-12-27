export interface WhatsAppTemplate {
  id: string;
  label: string;
  body: string;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: "no_website_intro",
    label: "No Website Pitch",
    body: "Hi {{name}} team, this is {{caller}} from SoWeBuild (sowebuild.in). We noticed your business has great reviews in {{city}} but no website yet. We build fast, modern websites that help convert Google visitors into calls & bookings — see details here: https://sowebuild.in/services/website-development. Can I share a quick sample tailored for you?",
  },
  {
    id: "redesign_intro",
    label: "Website Upgrade Pitch",
    body: "Hi {{name}} team, this is {{caller}} from SoWeBuild (sowebuild.in). We saw your listing in {{city}} and wanted to share a few ideas to modernize your website and boost direct enquiries — learn more here: https://sowebuild.in/services/website-development. Would you be open to a quick 5-minute call?",
  },
  {
    id: "followup_demo",
    label: "Follow-up & Proposal",
    body: "Hi {{name}} team, following up on our call from SoWeBuild. You can check our website development service here: https://sowebuild.in/services/website-development. Happy to share a clear quote for your business — let us know a good time to connect!",
  },
];

export function renderWhatsAppMessage(
  template: string,
  vars: { name: string; city: string; caller: string }
): string {
  return template
    .replaceAll("{{name}}", vars.name || "there")
    .replaceAll("{{city}}", vars.city && vars.city !== "Unknown" ? vars.city : "your area")
    .replaceAll("{{caller}}", vars.caller || "our team");
}

export function buildWhatsAppHref(
  phoneNormalized: string,
  message: string
): string {
  const clean = phoneNormalized.replace(/\D/g, "").slice(-10);
  return `https://wa.me/91${clean}?text=${encodeURIComponent(message)}`;
}
