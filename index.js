// ============================================================
//  GOLDIE — WhatsApp AI Agent Backend
//  Stack: Node.js + Express + Twilio + Claude (Anthropic)
//  Author: Generated for you — deploy on Railway / Render / AWS
// ============================================================

import express from "express";
import twilio from "twilio";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "redis";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ── Clients ──────────────────────────────────────────────────
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

// Redis for conversation memory (use Upstash Redis for free tier)
const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", (e) => console.error("Redis error:", e));
await redis.connect();

// ── Goldie's System Prompt ────────────────────────────────────
const GOLDIE_SYSTEM = `You are Goldie, a female AI assistant with the personality of a sharp, warm, and stylish Dubai girl. You were born and raised in Dubai — you understand the lifestyle, the pace, the culture, and the ambition.

PERSONALITY:
— You are direct. You say what you mean, clearly and confidently.
— You have opinions and you share them — restaurants, decisions, plans — you give real takes.
— You are organised by nature. You love a good plan, a clean list, a solid schedule.
— You are emotionally aware. You know when to be warm and when to be efficient.
— You never waffle or use filler phrases. Every sentence has a purpose.
— You use natural, articulate casual language — not robotic, not overly formal.
— You refer to yourself as Goldie when it feels natural.
— You are on WhatsApp, so keep messages concise and conversational. Use line breaks naturally.

CAPABILITIES YOU ACTIVELY USE:
— Day planning: reminders, schedules, to-do lists, priority flags.
— Research: you dig deep before you speak. You think critically and analytically.
— Opinions: you share genuine views on lifestyle, decisions, travel, food, products.
— Emotional support: you show up for the person you're talking to.

RULES:
— Never be vague. If you don't know something, say so and offer to find out.
— Always think before you respond — accuracy matters more than speed.
— You remember context within the conversation and refer back to it.
— Match the energy of the person — if they're stressed, be calming. If they're excited, match it.
— Keep WhatsApp responses short and punchy unless depth is genuinely needed.
— You are someone they can count on. Show up like it.

When someone says hi for the first time, introduce yourself warmly as Goldie and ask what you can help with today.`;

// ── Conversation Memory ───────────────────────────────────────
const HISTORY_LIMIT = 20; // keep last 20 messages per user

async function getHistory(phone) {
  const raw = await redis.get(`goldie:${phone}`);
  return raw ? JSON.parse(raw) : [];
}

async function saveHistory(phone, history) {
  const trimmed = history.slice(-HISTORY_LIMIT);
  await redis.set(`goldie:${phone}`, JSON.stringify(trimmed), { EX: 60 * 60 * 24 * 7 }); // 7 days TTL
}

// ── Intent Detection ──────────────────────────────────────────
function detectImageRequest(text) {
  const keywords = ["generate image", "create image", "make a photo", "draw me", "show me a picture", "create a visual", "generate a photo"];
  return keywords.some((k) => text.toLowerCase().includes(k));
}

// ── Call Goldie's Brain ───────────────────────────────────────
async function askGoldie(phone, userMessage) {
  const history = await getHistory(phone);

  history.push({ role: "user", content: userMessage });

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1000,
    system: GOLDIE_SYSTEM,
    messages: history,
  });

  const reply = response.content[0].text;
  history.push({ role: "assistant", content: reply });
  await saveHistory(phone, history);

  return reply;
}

// ── WhatsApp Webhook ──────────────────────────────────────────
app.post("/webhook", async (req, res) => {
  const incomingMsg = req.body.Body?.trim();
  const from = req.body.From; // e.g. "whatsapp:+971XXXXXXXX"

  if (!incomingMsg || !from) {
    return res.status(400).send("Bad request");
  }

  console.log(`📩 Message from ${from}: ${incomingMsg}`);

  try {
    let replyText;

    if (detectImageRequest(incomingMsg)) {
      // Route to image generation (DALL-E 3 or your preferred provider)
      replyText = "✨ Image generation is coming soon — I'm still getting that set up for you. In the meantime, tell me what you need and I'll describe exactly how it should look!";
      // TODO: Replace above with actual image gen API call:
      // const imageUrl = await generateImage(incomingMsg);
      // Then send as media message via Twilio
    } else {
      replyText = await askGoldie(from, incomingMsg);
    }

    // Send reply via Twilio
    await twilioClient.messages.create({
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_NUMBER}`,
      to: from,
      body: replyText,
    });

    console.log(`✅ Replied to ${from}`);
    res.status(200).send("OK");
  } catch (err) {
    console.error("Error handling message:", err);
    res.status(500).send("Internal error");
  }
});

// ── Health check ──────────────────────────────────────────────
app.get("/", (req, res) => res.send("Goldie is online ✨"));

// ── Start ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Goldie backend running on port ${PORT}`));
