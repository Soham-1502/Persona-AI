import { NextResponse } from 'next/server';
import { audioFile, requireUser, route } from '@/lib/api';
import { withGroqFallback } from '@/lib/groq-keys';
import { WHISPER_MODEL } from '@/lib/ai-models';

/**
 * POST handler for audio transcription
 * Expects a FormData object containing an 'audio' or 'file' blob
 */
export const POST = route(async (req) => {
    // 1. Parse the incoming Form Data
    await requireUser(req, { name: 'whisper', limit: 40 });
    const file = audioFile(await req.formData(), 'file');

    // 2. Call Groq Whisper Large v3
    // The Groq SDK handles the conversion from Web File/Blob to the appropriate stream
    const transcription = await withGroqFallback((groqClient) => 
      groqClient.audio.transcriptions.create({
        file,
        model: WHISPER_MODEL,
        // IMPORTANT: We prompt the AI to keep disfluencies for our clutter audit
        prompt: "Transcribe the audio exactly as spoken. Include all filler words like um, ah, uh, like, so, and basically. Do not clean up the speech.",
        response_format: "verbose_json",
        temperature: 0, // Keep it deterministic
        language: "en", // Optional: Force English for better precision
      })
    );

    // 3. Return the transcription text to the frontend
    return NextResponse.json({
      success: true,
      text: transcription.text,
    });
});

/**
 * Optional: Next.js Config
 * If you are deploying to Vercel and expect long recordings, 
 * you may need to increase the maximum execution time.
 */
export const maxDuration = 300; // 60 seconds (requires Pro plan on Vercel)