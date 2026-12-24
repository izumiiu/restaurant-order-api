import { describe, it, expect } from "vitest";
import request from 'supertest';
import app from '../src/app.js';
import { loginAs } from "./helper.js";

describe('GET /order', () => {
  it('ไม่มี token ต้องได้ 401', async () => {
    const res = await request(app).get('/order');
    expect(res.status).toBe(401);
  });

  it('token ของ customer ต้องได้ 403', async () => {
    const token = await loginAs('customer');
    const res = await request(app).get('/order').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('token ของ employee ต้องได้ 200', async () => {
    const token = await loginAs('employee');
    const res = await request(app).get('/order').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

describe('POST /order', () => {
  it('สั่งบิลเปล่าโดยไม่มี token ต้องได้ 400 (ไม่ใช่ 401)', async () => {
    const res = await request(app).post('/order').send({ items: [] });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /order/:id/status', () => {
  it('customer ต้องได้ 403', async() => {
    const token = await loginAs('customer');
    const res = await request(app).patch('/order/507f1f77bcf86cd799439011/status').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  })
})

