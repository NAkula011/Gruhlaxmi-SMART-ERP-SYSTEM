import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type ScanInput = { imageDataUrl: string };

function getGeminiApiKey() {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
}

function extractJson(text: string) {
  const cleaned = text.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return cleaned.slice(start, end + 1);
  return cleaned;
}

export const scanBillImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: ScanInput) => d)
  .handler(async ({ data }) => {
    const apiKey = getGeminiApiKey();
    if (!apiKey) return { ok: false, error: "AI not configured" };

    if (!data.imageDataUrl?.startsWith("data:image/")) {
      return { ok: false, error: "Please upload a valid image" };
    }

    const [meta, base64Data] = data.imageDataUrl.split(",");
    const mimeType = meta.match(/data:(.*);base64/)?.[1] || "image/jpeg";
    if (!base64Data) return { ok: false, error: "Invalid image payload" };

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const prompt = `You are a retail OCR + bill intelligence engine for India.
Read the uploaded bill/receipt image and return STRICT JSON only with this structure:
{
  "classification": "sale_receipt" | "expense_bill" | "purchase_bill" | "other",
  "document_title": string | null,
  "bill_number": string | null,
  "vendor_name": string | null,
  "customer_name": string | null,
  "bill_date": "YYYY-MM-DD" | null,
  "currency": "INR",
  "total_amount": number | null,
  "tax_amount": number | null,
  "payment_mode": "cash" | "upi" | "card" | "credit" | null,
  "items": [{"name": string, "quantity": number, "unit_price": number, "line_total": number}],
  "ocr_text": string,
  "notes": string | null
}
Rules:
- Keep numbers numeric only.
- If missing, use null.
- Keep ocr_text as readable extracted text.
- Do not return markdown, only JSON.`;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: base64Data } },
            ],
          }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!response.ok) {
        const t = await response.text().catch(() => "");
        return { ok: false, error: `Scan failed (${response.status})${t ? `: ${t}` : ""}` };
      }

      const json = await response.json();
      const out = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!out) return { ok: false, error: "No scan output received" };

      const parsed = JSON.parse(extractJson(out));
      return { ok: true, result: parsed };
    } catch (e: any) {
      return { ok: false, error: e?.message ?? "Scan failed" };
    }
  });
