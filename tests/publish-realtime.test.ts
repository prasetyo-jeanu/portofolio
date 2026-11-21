import { describe, expect, test } from 'bun:test';
import {
  publishEmitter,
  getActivePublishState,
  type PublishStage,
} from '../src/lib/publish';

describe('Realtime Publish Pipeline Event Bus & State', () => {
  test('initial publish state has expected structure', () => {
    const state = getActivePublishState();
    expect(state).toBeDefined();
    expect(state).toHaveProperty('status');
    expect(state).toHaveProperty('currentStage');
    expect(state).toHaveProperty('logs');
    expect(Array.isArray(state.logs)).toBe(true);
  });

  test('publishEmitter emits stage and log events correctly', async () => {
    let receivedStage: { stage: PublishStage; message: string } | null = null;
    let receivedLog: { line: string; timestamp: string } | null = null;

    const onStage = (data: { stage: PublishStage; message: string }) => {
      receivedStage = data;
    };
    const onLog = (data: { line: string; timestamp: string }) => {
      receivedLog = data;
    };

    publishEmitter.on('stage', onStage);
    publishEmitter.on('log', onLog);

    publishEmitter.emit('stage', { stage: 'build', message: 'Running Astro build...' });
    publishEmitter.emit('log', { line: 'Building 12 pages...', timestamp: new Date().toISOString() });

    expect((receivedStage as any)).toEqual({ stage: 'build', message: 'Running Astro build...' });
    expect((receivedLog as any)?.line).toBe('Building 12 pages...');

    publishEmitter.off('stage', onStage);
    publishEmitter.off('log', onLog);
  });

  test('SSE stream route requires authentication', async () => {
    const { GET: getStream } = await import('../src/pages/api/admin/publish/stream');
    const unauthContext: any = {
      locals: {},
      request: new Request('http://localhost:4321/api/admin/publish/stream'),
    };
    const res = await getStream(unauthContext);
    expect(res.status).toBe(401);
  });

  test('SSE stream route returns event-stream response for authenticated user', async () => {
    const { GET: getStream } = await import('../src/pages/api/admin/publish/stream');
    const controller = new AbortController();
    const authContext: any = {
      locals: { user: { id: 1, email: 'admin@example.com', name: 'Admin' } },
      request: new Request('http://localhost:4321/api/admin/publish/stream', {
        signal: controller.signal,
      }),
    };
    const res = await getStream(authContext);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');

    const reader = res.body?.getReader();
    expect(reader).toBeDefined();
    if (reader) {
      const { value } = await reader.read();
      const text = new TextDecoder().decode(value);
      expect(text).toContain('event: init');
      reader.cancel();
    }
    controller.abort();
  });
});
