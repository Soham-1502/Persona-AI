import LegalPage from '@/app/components/landing/LegalPage';

export const metadata = { title: 'Privacy Policy' };

const sections = [
  {
    heading: 'What we store',
    body: [
      'Your account: name, username, email, picture, and a protected (hashed) form of your password. If you use Google Sign-In, Google gives us your name, email and picture.',
      'Your activity: quiz answers and scores, mentor chats, Confidence Coach answers and measurements, lesson results, video notes, reminders and settings.',
      'Your setup choices (goal, daily pace, coaching style and mentor) and your time zone, so that days end at your midnight.',
      'Messages you send through the contact page, the Help & Feedback window or the waitlist.',
      'When something breaks, we store the error and the page it happened on for 30 days, without your name or account.',
      'When you sign up with an email address, your details are held for up to 1 hour while we wait for the code we emailed you. If you do not enter it, they are deleted.',
    ],
  },
  {
    heading: 'Camera and microphone',
    body: [
      'The camera and microphone start only when you turn them on.',
      'Confidence Coach analyses your camera picture in your browser. The video is not sent to us; only the measurements, your spoken answer as text and the AI feedback on it are saved.',
      'In lesson speaking rounds, your recording is sent to an AI service to be turned into text. We save the text, not the recording. Speech recognition in your browser may also be processed by the browser maker.',
    ],
  },
  {
    heading: 'Who receives your data',
    body: [
      'What you type or say in an AI feature is sent to AI providers (Groq, Google Gemini and OpenAI) to create the reply. Text that is read aloud is spoken by the voices of your browser. Some of those voices are processed by the browser maker.',
      'We also use MongoDB to store data, Vercel to run the website, Google for sign-in and email, and YouTube for videos.',
    ],
  },
  {
    heading: 'Your choices',
    body: [
      'In Settings you can turn reminder emails, account emails, push notifications, your public profile and usage counts on or off. Public profile, reminder emails, push and usage counts are off until you turn them on.',
      'Usage counts are daily totals per section. They do not include your name or account.',
      'Deleting a mentor chat erases its text. Only the days you used it are kept, for your streak.',
      'Deleting a reminder erases it and its notifications.',
      'You can delete your account and its data yourself: Settings, Privacy, Delete account. To see or correct your data, write to us through the contact page.',
    ],
  },
  {
    heading: 'Browser storage',
    body: [
      'You stay logged in with a cookie that scripts on the page cannot read. It is used only for your login.',
      'Your browser also keeps your name and picture, theme and unfinished quizzes so the site works between visits. Logging out removes your login, name and picture.',
    ],
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" updated="27 December 2026" sections={sections} />;
}
