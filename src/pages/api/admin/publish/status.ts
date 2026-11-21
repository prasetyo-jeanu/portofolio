import type { APIRoute } from 'astro';
import { desc } from 'drizzle-orm';
import { db } from '../../../../db';
import { publishingJobs } from '../../../../db/schema';
import { getActivePublishState, isPublishRunning } from '../../../../lib/publish';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) {
    return new Response(JSON.stringify({ error: 'Authentication required.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const isRunning = await isPublishRunning();
  const activeState = getActivePublishState();
  const recentJobs = await db
    .select()
    .from(publishingJobs)
    .orderBy(desc(publishingJobs.startedAt))
    .limit(5);

  return new Response(
    JSON.stringify({
      isRunning,
      activeState,
      recentJobs,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
};
