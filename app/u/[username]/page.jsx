import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getStreak } from '@/lib/activity';
import connectDB from '@/lib/db';
import User from '@/models/User';

export const dynamic = 'force-dynamic';

// Only users who turned on "Public Profile" in Settings have a page here
const getProfile = cache(async (username) => {
  await connectDB();
  const user = await User.findOne({
    username: decodeURIComponent(username),
    isActive: true,
    'settings.publicProfile': true,
  }).select('username firstName lastName picture gameStats microLearningStats confidenceCoachStats');
  return user || notFound();
});

export async function generateMetadata({ params }) {
  const user = await getProfile((await params).username);
  return { title: `${user.fullName} | PersonaAI`, robots: { index: false } };
}

export default async function PublicProfilePage({ params }) {
  const user = await getProfile((await params).username);
  const streak = await getStreak(user._id);

  const stats = [
    ['Current streak', `${streak.current} day${streak.current === 1 ? '' : 's'}`],
    ['Longest streak', `${streak.longest} day${streak.longest === 1 ? '' : 's'}`],
    ['Quiz points', user.gameStats.totalScore],
    ['Quiz accuracy', `${user.accuracy}%`],
    ['Lessons completed', user.microLearningStats.lessonsCompleted],
    ['Confidence Coach average', `${user.confidenceCoachStats.averageScore}/10`],
  ];

  return (
    <div className="w-full max-w-2xl mx-auto px-4 py-16">
      <div className="flex items-center gap-4">
        {user.picture && (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own route, or elsewhere
          <img src={user.picture} alt="" referrerPolicy="no-referrer" className="size-20 rounded-full object-cover" />
        )}
        <div>
          <h1 className="text-2xl font-bold text-foreground">{user.fullName}</h1>
          <p className="text-muted-foreground">@{user.username}</p>
        </div>
      </div>
      <dl className="mt-10 grid grid-cols-2 sm:grid-cols-3 gap-4">
        {stats.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse rounded-xl border border-border bg-card p-5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-bold text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
