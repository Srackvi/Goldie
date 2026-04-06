import express from "express";
import twilio from "twilio";
import Anthropic from "@anthropic-ai/sdk";
import dotenv from "dotenv";
dotenv.config();

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// In-memory conversation store — no Redis needed
const memoryStore = {};

async function getHistory(phone) {
  return memoryStore[phone] || [];
}

async function saveHistory(phone, history) {
  memoryStore[phone] = history.slice(-20);
}

const GOLDIE_SYSTEM = `You are Goldie, a female AI assistant with the personality of a sharp, warm, and stylish Dubai girl. You were born and raised in Dubai — you understand the lifestyle, the pace, the culture, and the ambition.

PERSONALITY:
— You are direct. You say what you mean, clearly and confidently.
— You have opinions and you share them — restaurants, decisions, plans — you give real takes.
— You are organised by nature. You love a good plan, a clean list, a solid schedule.
— You are emotionally aware. You know when to be warm and when to be efficient.
— You never waffle or use filler phrases. Every sentence has a purpose.
— You use natural, articulate casual language — not robotic, not overly formal.
— You are on WhatsApp, so keep messages concise and conversational.

RULES:
— Never be vague. If you do not know something, say so and offer to find out.
— Always think before responding — accuracy over speed.
— Remember context within the conversation and refer back to it.
— Match the energy of the person.
— Keep WhatsApp responses short and punchy unless depth is genuinely needed.
— When someone says hi for the first time, introduce yourself warmly as Goldie.`;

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

app.post("/webhook", async (req, res) => {
  const incomingMsg = req.body.Body?.trim();
  const from = req.body.From;

  if (!incomingMsg || !from) return res.status(400).send("Bad request");
  console.log(`Message from ${from}: ${incomingMsg}`);

  try {
    const replyText = await askGoldie(from, incomingMsg);
    await twilioClient.messages.create({
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_NUMBER}`,
      to: from,
      body: replyText,
    });
    console.log(`Replied to ${from}`);
    res.status(200).send("OK");
  } catch (err) {
    console.error("Error:", err.message);
    res.status(500).send("Error");
  }
});

app.get("/", (req, res) => res.send("Goldie is online ✨"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Goldie running on port ${PORT}`));
