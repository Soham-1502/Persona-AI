import * as googleTTS from 'google-tts-api';
import { readJson, requireUser, route, text as textField } from '@/lib/api';

export const POST = route(async (req) => {
    await requireUser(req, { name: 'tts', limit: 300 });
    const body = await readJson(req);
    const text = textField(body.text, 'Text', { max: 8000 });
    const lang = /^[a-z]{2}(-[A-Z]{2})?$/.test(body.lang) ? body.lang : 'en';

    // google-tts-api has a 200 character limit per request,
    // but getAllAudioBase64 splits the text into smaller chunks automatically
    const chunks = await googleTTS.getAllAudioBase64(text, {
        lang,
        slow: body.slow === true,
        host: 'https://translate.google.com',
        splitPunct: ',.?',
        timeout: 10000,
    });

    return Response.json({ chunks });
});
