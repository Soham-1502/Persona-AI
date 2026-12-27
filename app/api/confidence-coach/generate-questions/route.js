import { NextResponse } from 'next/server';
import { withGeminiFallback } from '@/lib/gemini-keys';
import { GROQ_THINKING } from '@/lib/ai-models';
import { ApiError, readJson, requireUser, route, text } from '@/lib/api';
import { Question } from '@/models/Question';
import { safeError } from "@/lib/safe-error";

// Same list as in ConfidenceCoachUI.jsx
const SCENARIOS = [
    'Job Interview', 'Presentation', 'Networking', 'Negotiation',
    'Crisis Management', 'Impromptu Pitch', 'Hostile Q&A', 'Salary Discussion',
];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Expert'];

export const POST = route(async (req) => {
        await requireUser(req, { name: 'coach-questions', limit: 120 });
        const body = await readJson(req);
        const { scenarioType } = body;
        if (!SCENARIOS.includes(scenarioType)) throw new ApiError(400, 'Invalid scenarioType');
        const difficulty = body.difficulty ?? 'Beginner';
        if (!DIFFICULTIES.includes(difficulty)) throw new ApiError(400, 'Invalid difficulty');
        const previousQuestions = (Array.isArray(body.previousQuestions) ? body.previousQuestions : [])
            .filter((q) => typeof q === 'string')
            .slice(-30)
            .map((q) => q.slice(0, 500));

        let selectedQuestion = null;
        let cacheCheckRetries = 3;

        // Attempt up to 3 times to atomically grab a valid question from cache
        while (!selectedQuestion && cacheCheckRetries > 0) {
            const cacheDoc = await Question.findOne({ scenario: scenarioType, difficulty });
            
            if (cacheDoc && cacheDoc.questions.length >= 5) {
                const validQuestions = cacheDoc.questions.filter(q => !previousQuestions.includes(q));
                
                if (validQuestions.length > 0) {
                    const candidate = validQuestions[Math.floor(Math.random() * validQuestions.length)];
                    
                    // Atomically pull to prevent race condition (e.g. 2 simultaneous requests returning same question)
                    const updateResult = await Question.findOneAndUpdate(
                        { scenario: scenarioType, difficulty, questions: candidate },
                        { $pull: { questions: candidate } },
                        { returnDocument: "after" }
                    );

                    if (updateResult) {
                        selectedQuestion = candidate;
                        break; 
                    }
                    // If updateResult is null, the chosen question was just pulled by another request. Loop and retry.
                } else {
                    break; // Have questions, but none are valid. Force new Gemini generation.
                }
            } else {
                break; // Less than 5 questions, trigger generation buffer.
            }
            cacheCheckRetries--;
        }

        // Cache hit -> instantly return
        if (selectedQuestion) {
            return NextResponse.json({ success: true, question: selectedQuestion });
        }

        // Cache miss -> Generate 20 and refill buffer
        let difficultyModifiers = "";
        if (difficulty === "Beginner") {
            difficultyModifiers = "Make them simple, common, and straightforward.";
        } else if (difficulty === "Intermediate") {
            difficultyModifiers = "Make them slightly challenging and require some thought.";
        } else if (difficulty === "Expert") {
            difficultyModifiers = "Make them highly complex, aggressive, tricky, or niche to simulate intense pressure.";
        }

        // The result is shared with everyone, so no text from the browser goes into this prompt.
        // Repeats are filtered out below.
        const prompt = `Generate exactly 20 realistic practice questions for a "${scenarioType}" scenario, to be spoken aloud by the user. ${difficultyModifiers} Return ONLY a JSON array of strings containing the questions. Do not include markdown formatting or the \`\`\`json block. Just the raw array bracket.`;

        const text = await withGeminiFallback(async (client, modelName, provider) => {
            if (provider === 'gemini') {
                const model = client.getGenerativeModel({ model: modelName });
                const result = await model.generateContent(prompt);
                return result.response.text().trim();
            } else {
                // Groq Fallback Adapter
                const completion = await client.chat.completions.create({
                    messages: [{ role: "user", content: prompt }],
                    model: modelName,
                    temperature: 0.7,
                    ...GROQ_THINKING,
                });
                return completion.choices[0]?.message?.content || "";
            }
        });

        // Parse JSON safely
        let questionsArray = [];
        try {
            questionsArray = JSON.parse(text);
        } catch (e) {
            // Regex fallback if LLM wraps in markdown
            const match = text.match(/\[.*\]/s);
            if (match) {
                try {
                    questionsArray = JSON.parse(match[0]);
                } catch (innerE) {
                    console.error("Failed to parse JSON array from regex match:", safeError(innerE));
                }
            }
        }

        // Clean-split fallback if all JSON parsing utterly fails
        if (!Array.isArray(questionsArray) || questionsArray.length === 0) {
            questionsArray = text.split('\n')
                                 .map(q => q.trim().replace(/^[\d\-\*\.]+\s*/, '').replace(/^"|"$/g, ''))
                                 .filter(q => q.length > 10);
        }

        // Sanity fallback: if EVERYTHING failed we just provide a basic single question
        if (!Array.isArray(questionsArray) || questionsArray.length === 0) {
            questionsArray = [`Can you describe a challenging situation in a ${scenarioType} scenario?`];
        }

        // Select the one question we intend to immediately return (avoid previousQuestions)
        let validGenerated = questionsArray.filter(q => !previousQuestions.includes(q));
        if (validGenerated.length === 0) validGenerated = questionsArray; 

        const questionToReturn = validGenerated[0];

        // The remaining 19 go straight to MongoDB
        const questionsToCache = questionsArray.filter(q => q !== questionToReturn);

        if (questionsToCache.length > 0) {
            await Question.findOneAndUpdate(
                { scenario: scenarioType, difficulty },
                { 
                    $push: { questions: { $each: questionsToCache } },
                    $setOnInsert: { createdAt: new Date() }
                },
                { upsert: true }
            );
        }

        return NextResponse.json({ success: true, question: questionToReturn });
});
