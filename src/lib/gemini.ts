type GeminiPart = { text?: string; functionCall?: { name: string; args?: any } };

function getGeminiApiKey() {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
}

function getGeminiUrl(model: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${getGeminiApiKey()}`;
}

function getTextFromParts(parts: GeminiPart[] | undefined) {
  return (parts ?? []).map((part) => part.text ?? "").join("").trim();
}

async function postGemini(body: Record<string, any>, model = "gemini-2.5-flash") {
  const key = getGeminiApiKey();
  if (!key) return { ok: false as const, error: "AI not configured" };

  const response = await fetch(getGeminiUrl(model), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const message = await response.text().catch(() => "");
    return { ok: false as const, error: `Gemini failed (${response.status})${message ? `: ${message}` : ""}` };
  }

  const json = await response.json();
  return { ok: true as const, json };
}

export async function geminiFunctionCall(options: {
  model?: string;
  systemInstruction: string;
  userText: string;
  functionName: string;
  functionDescription: string;
  parameters: Record<string, any>;
}) {
  const result = await postGemini({
    systemInstruction: { parts: [{ text: options.systemInstruction }] },
    contents: [{ role: "user", parts: [{ text: options.userText }] }],
    tools: [{ functionDeclarations: [{ name: options.functionName, description: options.functionDescription, parameters: options.parameters }] }],
    toolConfig: {
      functionCallingConfig: {
        mode: "ANY",
        allowedFunctionNames: [options.functionName],
      },
    },
  }, options.model);

  if (!result.ok) return result;

  const parts = result.json?.candidates?.[0]?.content?.parts as GeminiPart[] | undefined;
  const fn = parts?.find((part) => part.functionCall);
  if (!fn?.functionCall?.args) return { ok: false as const, error: "Could not understand. Try again." };

  return { ok: true as const, args: fn.functionCall.args, raw: result.json };
}

export async function geminiText(options: {
  model?: string;
  systemInstruction: string;
  userText: string;
}) {
  const result = await postGemini({
    systemInstruction: { parts: [{ text: options.systemInstruction }] },
    contents: [{ role: "user", parts: [{ text: options.userText }] }],
  }, options.model);

  if (!result.ok) return result;

  const parts = result.json?.candidates?.[0]?.content?.parts as GeminiPart[] | undefined;
  const text = getTextFromParts(parts);
  return { ok: true as const, text: text || "No insights returned.", raw: result.json };
}
