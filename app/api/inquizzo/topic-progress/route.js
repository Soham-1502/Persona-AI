import { NextResponse } from 'next/server';
import { requireUser, route } from '@/lib/api';
import UserAttempt from '@/models/UserAttempt';

// Questions answered per topic, as { "science/physics/mechanics/laws-of-motion": 4 }
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const rows = await UserAttempt.aggregate([
    { $match: { userId: user._id, moduleId: 'inQuizzo', topicPath: { $type: 'string' } } },
    { $group: { _id: '$topicPath', answered: { $sum: 1 } } },
  ]);
  return NextResponse.json({ answered: Object.fromEntries(rows.map((r) => [r._id, r.answered])) });
});
