import type { APIRoute } from 'astro';
import { publishEmitter, getActivePublishState } from '../../../../lib/publish';

export const prerender = false;

export const GET: APIRoute = async ({ locals, request }) => {
  if (!locals.user) {
    return new Response(JSON.stringify({ error: 'Authentication required.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (event: string, data: any) => {
        try {
          const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          // stream might be closed
        }
      };

      // 1. Send initial state immediately
      sendEvent('init', getActivePublishState());

      // 2. Attach event listeners
      const onState = (data: any) => sendEvent('state', data);
      const onStage = (data: any) => sendEvent('stage', data);
      const onLog = (data: any) => sendEvent('log', data);
      const onComplete = (data: any) => sendEvent('complete', data);

      publishEmitter.on('state', onState);
      publishEmitter.on('stage', onStage);
      publishEmitter.on('log', onLog);
      publishEmitter.on('complete', onComplete);

      // Keepalive ping every 15s to prevent timeouts
      const pingInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          clearInterval(pingInterval);
        }
      }, 15000);

      // 3. Clean up on disconnect / abort
      const cleanup = () => {
        clearInterval(pingInterval);
        publishEmitter.off('state', onState);
        publishEmitter.off('stage', onStage);
        publishEmitter.off('log', onLog);
        publishEmitter.off('complete', onComplete);
        try {
          controller.close();
        } catch {}
      };

      request.signal.addEventListener('abort', cleanup);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
};
