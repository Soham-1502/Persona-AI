import { NextResponse } from 'next/server';
import { readJson, requireUser, route, text, longText } from '@/lib/api';
import { withGroqFallback } from '@/lib/groq-keys';
import { GROQ_MODELS, GROQ_THINKING } from '@/lib/ai-models';
import { ConfidenceCoachSession } from '@/models/ConfidenceCoachSession';

export const POST = route(async (req) => {
        const user = await requireUser(req, { name: 'coach-ideal', limit: 40 });
        const body = await readJson(req);
        const question = text(body.question, 'question', { max: 1000 });
        const scenarioType = text(body.scenarioType, 'scenarioType', { max: 100 });
        const difficulty = text(body.difficulty, 'difficulty', { max: 30, required: false });
        const sessionId = text(body.sessionId, 'sessionId', { max: 100, required: false });
        const userTranscript = longText(body.userTranscript, 10000);

        const transcriptSection = userTranscript
            ? `USER'S ACTUAL ANSWER:\n"${userTranscript}"\n`
            : `USER'S ACTUAL ANSWER: (no speech detected)\n`;

        const prompt = `
You are an elite communication coach specializing in "${scenarioType}" scenarios.

QUESTION ASKED:
"${question}"

${transcriptSection}

SCENARIO: ${scenarioType} | DIFFICULTY: ${difficulty || 'Beginner'}

Your task is to generate two things:

1. A concise IDEAL ANSWER (2-4 short paragraphs) — what a highly confident, well-prepared person would say in response to this "${scenarioType}" question. It should be:
   - Natural and conversational, not robotic
   - Well-structured: opening hook → key points → confident close
   - Tailored specifically to the "${scenarioType}" context
   - Appropriate for "${difficulty || 'Beginner'}" difficulty level

2. A SHORT ANNOTATION of the user's actual answer (1-2 sentences) — briefly note what they did well and what was missing. If no speech was detected, say so.

Return STRICT JSON in this format:
{
  "idealAnswer": "Full ideal answer text here...",
  "annotation": "Brief 1-2 sentence annotation of the user's actual answer..."
}
        `;

        const chatCompletion = await withGroqFallback((groqClient, model) =>
            groqClient.chat.completions.create({
                messages: [{ role: 'user', content: prompt }],
                model,
                ...GROQ_THINKING,
                response_format: { type: 'json_object' }
            }),
            { models: GROQ_MODELS }
        );

        const content = JSON.parse(chatCompletion.choices[0].message.content);

        const ideal = {
            idealAnswer: String(content.idealAnswer || ''),
            annotation: String(content.annotation || '')
        };

        // Kept with the session, so opening it later shows the same answer
        if (sessionId && ideal.idealAnswer) {
            await ConfidenceCoachSession.updateOne({ userId: user._id, sessionId }, { $set: { idealAnswer: ideal } });
        }

        return NextResponse.json({ success: true, ...ideal });
});
