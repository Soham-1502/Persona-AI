import LegalPage from '@/app/components/landing/LegalPage';

export const metadata = { title: 'Terms of Use | PersonaAI' };

const sections = [
  {
    heading: 'Using PersonaAI',
    body: [
      'PersonaAI helps you practise quizzes, speaking, social situations and short video lessons. By creating an account you agree to these terms.',
      'Give correct details when you sign up, and keep your password private. You are responsible for what happens in your account.',
    ],
  },
  {
    heading: 'AI answers can be wrong',
    body: [
      'Questions, scores, feedback and advice are made by AI models. They can contain mistakes. Check important facts yourself.',
      'The Social Mentor is not a doctor, therapist or lawyer. If you are in danger or need urgent help, contact your local emergency service.',
    ],
  },
  {
    heading: 'Fair use',
    body: [
      'Do not try to break, overload or misuse the service, get into other accounts, or use it for anything illegal or harmful.',
      'AI features have hourly limits so that they work for everyone. We may suspend accounts that break these terms.',
    ],
  },
  {
    heading: 'Videos and other services',
    body: ['Lessons use videos from YouTube, which belong to their creators. YouTube has its own terms.'],
  },
  {
    heading: 'Changes',
    body: ['Features and these terms can change. The date above shows the latest version. Questions? Use the contact page.'],
  },
];

export default function TermsPage() {
  return <LegalPage title="Terms of Use" updated="25 December 2026" sections={sections} />;
}
