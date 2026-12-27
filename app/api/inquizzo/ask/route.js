import { NextResponse } from "next/server";
import { readJson, requireUser, route, text } from "@/lib/api";
import { askQuizAi } from "@/lib/quiz-ai";
import { bankQuestion } from "@/lib/question-bank";
import FallbackQuestion from "@/models/FallbackQuestion";
import QuizQuestion from "@/models/QuizQuestion";
import { safeError } from "@/lib/safe-error";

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
    throw new Error("Could not extract JSON from AI response");
  }
}

function readQuestion(content) {
  const parsed = extractJSON(content);
  if (typeof parsed.question !== "string" || !parsed.question || !parsed.answer) {
    throw new Error("The AI reply had no question and answer");
  }
  return { question: parsed.question, answer: String(parsed.answer) };
}

const LEVELS = ["easy", "medium", "hard"];

export const POST = route(async (req) => {
  const user = await requireUser(req, { name: "ask", limit: 200 });
  const body = await readJson(req);

  const difficulty = LEVELS.includes(body.difficulty) ? body.difficulty : "medium";
  const path = ["subject", "category", "subCategory", "topic"].map((field) =>
    text(body[field], field, { max: 150, required: false }),
  );
  const selectedTopic = path.filter(Boolean).join(" > ") || "general knowledge";

  const { question, answer } = await generateQuestion(selectedTopic, difficulty, body.seenQuestions);

  // The answer stays on the server. /evaluate reveals it once the question is answered.
  const saved = await QuizQuestion.create({
    userId: user._id,
    question,
    answer,
    difficulty,
    topicPath: path.every(Boolean) ? path.join("/") : null,
  });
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

    try {
      return await askQuizAi(prompt, { temperature: 0.7, read: readQuestion });
    } catch (error) {
      console.warn("AI question generation failed, using a stored question:", safeError(error));
    }

    const [stored] = await FallbackQuestion.aggregate([
      { $match: { difficulty } },
      { $sample: { size: 1 } },
    ]).catch(() => []);
    if (stored?.question && stored?.answer) return { question: stored.question, answer: stored.answer };

    const { question, answer } = bankQuestion(selectedTopic, difficulty, seenQuestions);
    return { question, answer };
}
