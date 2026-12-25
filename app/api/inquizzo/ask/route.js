import { NextResponse } from "next/server";
import OpenAI from "openai";
import { withGeminiFallback } from "@/lib/gemini-keys";
import { readJson, requireUser, route, text } from "@/lib/api";
import { runGroqAction } from "@/lib/ai-handler";
import FallbackQuestion from "@/models/FallbackQuestion";
import QuizQuestion from "@/models/QuizQuestion";

// Initialize OpenAI
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "", maxRetries: 0 });

// Helper to extract JSON from potentially markdown-wrapped responses
function extractJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        return JSON.parse(match[1].trim());
      } catch (e) {
        console.warn("⚠️ Failed to parse markdown block JSON, trying regex...");
      }
    }
    const jsonMatch = text.match(/\{[\s\S]*"question"[\s\S]*"answer"[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch (e) {
        throw new Error("Could not parse extracted JSON object pattern");
      }
    }
    throw new Error("Could not extract JSON from AI response: " + text.substring(0, 100));
  }
}

const LEVELS = ["easy", "medium", "hard"];

const STATIC_POOL = [
  { question: "What is the capital of France?", answer: "Paris" },
  { question: "Who developed the theory of relativity?", answer: "Albert Einstein" },
  { question: "What is the largest planet in our solar system?", answer: "Jupiter" },
  { question: "Which element has the chemical symbol 'O'?", answer: "Oxygen" },
  { question: "What is the power house of the cell?", answer: "Mitochondria" },
];

export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "ask", limit: 200 });
  const body = await readJson(req);

  const difficulty = LEVELS.includes(body.difficulty) ? body.difficulty : "medium";
  const selectedTopic =
    ["subject", "category", "subCategory", "topic"]
      .map((field) => text(body[field], field, { max: 150, required: false }))
      .filter(Boolean)
      .join(" > ") || "general knowledge";

  const { question, answer } = await generateQuestion(selectedTopic, difficulty, body.seenQuestions);

  // The answer stays on the server. /evaluate reveals it once the question is answered.
  const saved = await QuizQuestion.create({ userId: user._id, question, answer, difficulty });
  return NextResponse.json({ questionId: saved._id, question });
});

async function generateQuestion(selectedTopic, difficulty, seenQuestions) {
    const difficultyLevel = difficulty.toUpperCase();
    // Only send SHORT snippets of recent questions to avoid blowing up the token count.
    // Groq free tier has 6000 TPM — sending 150 full questions used ~4600 tokens per request!
    // Increase buffer to help AI avoid repeats
    const recentSeen = Array.isArray(seenQuestions) ? seenQuestions.slice(-50) : [];
    let avoidClause = "";
    if (recentSeen.length > 0) {
      // Truncate each question to first 60 chars to minimize tokens
      const shortList = recentSeen.map((q, i) => `${i + 1}. ${String(q).substring(0, 60)}`).join("\n");
      avoidClause = `\nCRITICAL: Do NOT repeat any of these recent questions:\n${shortList}\n\nYou MUST generate a completely unique and novel challenge.`;
    }

    const rngSeed = Math.floor(Math.random() * 1000000);
    const prompt = `Generate ONE unique quiz question about "${selectedTopic}". Difficulty: ${difficultyLevel}.
Rules: Return ONLY valid JSON: {"question":"...","answer":"..."}
Be creative and original. Seed: ${rngSeed}.
${avoidClause}`;

    // Race top AI providers to get the fastest response
    const aiPromises = [];

    // 1. Groq Promise (Fastest usually)
    const groqPromise = (async () => {
      const completion = await runGroqAction((groq, model) =>
        groq.chat.completions.create({
          messages: [{ role: "user", content: prompt }],
          model: model,
          temperature: 0.7,
        })
      );
      const content = completion.choices[0]?.message?.content;
      if (!content) throw new Error("Groq returned empty content");
      return { content, source: "Groq (llama)" };
    })();
    aiPromises.push(groqPromise);

    // 2. OpenAI Promise (gpt-4o / gpt-3.5-turbo backup)
    const openAIPromise = (async () => {
      try {
        const completion = await openai.chat.completions.create({
          messages: [{ role: "user", content: prompt }],
          model: "gpt-4o",
          temperature: 0.7,
          response_format: { type: "json_object" },
        });
        const content = completion.choices[0]?.message?.content;
        if (!content) throw new Error("empty");
        return { content, source: "OpenAI (gpt-4o)" };
      } catch (err) {
        const completion = await openai.chat.completions.create({
          messages: [{ role: "user", content: prompt }],
          model: "gpt-3.5-turbo",
          temperature: 0.7,
        });
        const content = completion.choices[0]?.message?.content;
        if (!content) throw new Error("OpenAI returned empty content");
        return { content, source: "OpenAI (gpt-3.5-turbo)" };
      }
    })();
    aiPromises.push(openAIPromise);

    // 3. Gemini Promise (with fallback chain)
    const geminiPromise = (async () => {
      return await withGeminiFallback(async (client, modelName, provider) => {
        if (provider === 'gemini') {
          const model = client.getGenerativeModel({ model: modelName });
          const result = await model.generateContent(prompt);
          const content = result.response.text();
          if (!content) throw new Error("Gemini returned empty content");
          return { content, source: `Gemini (${modelName})` };
        } else {
          const completion = await client.chat.completions.create({
            messages: [{ role: "user", content: prompt }],
            model: modelName,
            temperature: 0.7,
          });
          const content = completion.choices[0]?.message?.content;
          if (!content) throw new Error("Groq fallback empty");
          return { content, source: `Groq Fallback (${modelName})` };
        }
      });
    })();
    aiPromises.push(geminiPromise);

    try {
      const bestResult = await Promise.any(aiPromises);
      const parsed = extractJSON(bestResult.content);
      if (typeof parsed.question === "string" && parsed.question && parsed.answer) {
        return { question: parsed.question, answer: String(parsed.answer) };
      }
    } catch (error) {
      console.warn("AI question generation failed, using a stored question:", error.message);
    }

    const [stored] = await FallbackQuestion.aggregate([
      { $match: { difficulty } },
      { $sample: { size: 1 } },
    ]).catch(() => []);
    return stored?.question && stored?.answer
      ? { question: stored.question, answer: stored.answer }
      : STATIC_POOL[Math.floor(Math.random() * STATIC_POOL.length)];
}
