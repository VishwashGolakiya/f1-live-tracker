import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../src/app.js';

describe('http endpoints', () => {
  it('returns health endpoints', async () => {
    const app = await buildApp();
    const res = await request(app.server).get('/healthz');
    expect(res.status).toBe(200);
    await app.close();
  });
});
