import { NextResponse } from 'next/server';
import { ApiError, readJson, requireUser, route, text, longText } from '@/lib/api';
import { PACE_GUIDE } from '@/lib/speech-metrics';
import { withGroqFallback } from '@/lib/groq-keys';
import { GROQ_MODELS, GROQ_THINKING } from '@/lib/ai-models';
import { ConfidenceCoachSession } from '@/models/ConfidenceCoachSession';

export const POST = route(async (req) => {
        const user = await requireUser(req, { name: 'coach-feedback', limit: 40 });
        const body = await readJson(req);
        const scenarioType = text(body.scenarioType, 'scenarioType', { max: 100 });
        const difficulty = text(body.difficulty, 'difficulty', { max: 30, required: false }) || 'Beginner';
        const question = text(body.question, 'question', { max: 1000, required: false });
        const sessionId = text(body.sessionId, 'sessionId', { max: 100, required: false });
        const userTranscript = longText(body.userTranscript, 10000);
        if (!body.metrics || typeof body.metrics !== 'object') throw new ApiError(400, 'metrics are required');
        const metrics = Object.fromEntries(
            ['eyeContact', 'posture', 'emotion', 'vocalStability', 'wpm', 'fillers'].map((key) => [
                key,
                String(body.metrics[key] ?? 'unknown').slice(0, 30),
            ])
        );

        // Build optional content section
        const contentSection = question && userTranscript
            ? `
                    QUESTION ASKED:
                    "${question}"

                    USER'S SPOKEN ANSWER (transcript):
                    "${userTranscript.trim() || "(no speech detected)"}"

                    CONTENT RELEVANCE ANALYSIS:
                    - Did the user actually address the question? Were their points relevant to the "${scenarioType}" scenario?
                    - Did they stay focused or go off-topic?
                    - Was the answer structured (intro, key points, conclusion)?
                    - Were there any critical omissions for this scenario type?
                    Include at least ONE of your 3 improvement areas addressing the CONTENT of what they said, not just delivery.
            `
            : ``;

        const prompt = `
                    You are an elite communication and confidence coach. 
                    The user just completed a "${scenarioType}" practice session at "${difficulty}" difficulty.
                    
                    DELIVERY METRICS:
                    - Eye Contact: ${metrics.eyeContact}%
                    - Posture/Presence: ${metrics.posture}%
                    - Emotion: ${metrics.emotion}
                    - Pitch Stability: ${metrics.vocalStability}%
                    - Speaking Pace (WPM): ${metrics.wpm}
                    - Filler Words: ${metrics.fillers}
                    ${contentSection}
                    Speaking pace guide (words per minute): ${PACE_GUIDE}
                    Eye Contact is the share of time the user looked towards the camera.
                    Focus on substance, presence, AND content quality.

                    You MUST generate exactly 3 specific "Areas for Improvement". Be critical but constructive.
                    For each area, suggest a relevant training category from this list: 
                    - communication
                    - posture
                    - confidence
                    - charisma
                    - emotional-intelligence
                    - motivation
                    - resilience
                    - self-discipline
                    - leadership

                    Return your response in strict JSON format. 
                    The output must be a JSON object with a "feedback" key containing an array of exactly 3 objects:
                    {
                      "feedback": [
                        {
                          "title": "SHORT TITLE IN ALL CAPS",
                          "description": "Concise, actionable advice.",
                          "iconType": "one of: camera, mic, zap, activity, eye, trending",
                          "category": "matching category from the list above",
                          "searchQuery": "2-3 word search query to find a relevant training video (e.g., 'improve posture hacks', 'eye contact tips')"
                        }
                      ]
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

        const rawContent = chatCompletion.choices[0].message.content;
        const content = JSON.parse(rawContent);
        const feedback = (Array.isArray(content.feedback) ? content.feedback : []).slice(0, 3).map((item) =>
            Object.fromEntries(
                ['title', 'description', 'iconType', 'category', 'searchQuery'].map((key) => [key, String(item?.[key] ?? '')])
            )
        );

        // Kept with the session, so opening it later shows the same feedback
        if (sessionId && feedback.length) {
            await ConfidenceCoachSession.updateOne({ userId: user._id, sessionId }, { $set: { aiFeedback: feedback } });
        }

        return NextResponse.json({ success: true, feedback });
});
