import { NextRequest, NextResponse } from 'next/server';
import { parseOrderHeuristic } from '@/lib/parser';
import type { ParsedOrder } from '@/lib/types';

export const runtime = 'nodejs';

const SYSTEM_PROMPT =
  'Extract a Philippine delivery order from the message. Return ONLY valid JSON with keys: ' +
  'buyer_name (string), buyer_phone (string normalized to 09XXXXXXXXX if PH mobile), ' +
  'items_summary (string), cod_amount (number in PHP, 0 if prepaid/paid), ' +
  'raw_address (string), landmark_note (string). No markdown fences.';

function sanitizeParsed(obj: unknown, fallback: ParsedOrder): ParsedOrder {
  if (!obj || typeof obj !== 'object') return fallback;
  const record = obj as Record<string, unknown>;
  const cod = Number(record.cod_amount);
  return {
    buyer_name: typeof record.buyer_name === 'string' ? record.buyer_name.trim() : fallback.buyer_name,
    buyer_phone: typeof record.buyer_phone === 'string' ? record.buyer_phone.trim() : fallback.buyer_phone,
    items_summary:
      typeof record.items_summary === 'string' ? record.items_summary.trim() : fallback.items_summary,
    cod_amount: Number.isFinite(cod) && cod >= 0 ? cod : fallback.cod_amount,
    raw_address: typeof record.raw_address === 'string' ? record.raw_address.trim() : fallback.raw_address,
    landmark_note:
      typeof record.landmark_note === 'string' ? record.landmark_note.trim() : fallback.landmark_note,
  };
}

function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

async function tryGroq(rawMessage: string, apiKey: string): Promise<unknown> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: rawMessage },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq error ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty Groq response');
  return parseJsonLoose(content);
}

async function tryGemini(rawMessage: string, apiKey: string): Promise<unknown> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: `${SYSTEM_PROMPT}\n\nMessage:\n${rawMessage}` }],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Gemini error ${res.status}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) throw new Error('Empty Gemini response');
  return parseJsonLoose(content);
}

export async function POST(req: NextRequest) {
  let rawMessage = '';
  try {
    const body = (await req.json()) as { text?: unknown };
    rawMessage = typeof body.text === 'string' ? body.text.trim() : '';
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!rawMessage) {
    return NextResponse.json({ error: 'Message text is required.' }, { status: 400 });
  }

  const fallback = parseOrderHeuristic(rawMessage);
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (groqKey) {
    try {
      const aiObj = await tryGroq(rawMessage, groqKey);
      return NextResponse.json({ parsed: sanitizeParsed(aiObj, fallback), engine: 'groq' });
    } catch {
      // Fall through silently to Gemini or heuristic
    }
  }

  if (geminiKey) {
    try {
      const aiObj = await tryGemini(rawMessage, geminiKey);
      return NextResponse.json({ parsed: sanitizeParsed(aiObj, fallback), engine: 'gemini' });
    } catch {
      // Fall through silently to heuristic
    }
  }

  return NextResponse.json({ parsed: fallback, engine: 'heuristic' });
}
