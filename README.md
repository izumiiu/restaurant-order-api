# Restaurant Order API

![CI](https://github.com/izumiiu/restaurant-order-api/actions/workflows/ci.yml/badge.svg)

Ordering backend designed around the real menu of a friend's omelette shop. Customers order without an account
and look up their order with a short code; staff log in to manage the menu and move orders through a status workflow.
Built with TypeScript, Express and MongoDB.

REST API สำหรับร้านข้าวไข่เจียว ลูกค้าสั่งได้โดยไม่ต้องสมัครสมาชิก ส่วนพนักงานต้อง login

## Overview

ระบบหลังบ้านของร้านอาหาร ครอบคลุมตั้งแต่การจัดการเมนู, รับออเดอร์, รวมไปถึงการติดตามสถานะออเดอร์จนเสร็จ 

**ลูกค้า** - ดูเมนู, เลือกเครื่องเพิ่มเติม และสั่งได้เลยโดยไม่ต้อง login (กรอกชื่อ เบอร์โทร และที่อยู่) ราคาคำนวณฝั่งเซิร์ฟเวอร์และบันทึกลงบิล ณ ตอนที่สั่ง หลังสั่งจะได้ `orderCode` 6 ตัว ใช้เช็คบิลและสถานะย้อนหลังได้

**พนักงาน** - ต้อง login ก่อน สามารถจัดการแก้ไข, เพิ่ม, ลบ, รายการเมนูในระบบได้ และสามารถดูรายการ order ที่เข้ามาทั้งหมดได้ สามารถอัพเดตสถานะของแต่ละ order ได้ โดยเปลี่ยนสถานะได้ตามลำดับเท่านั้น — ย้อนกลับหรือข้ามขั้นไม่ได้

## Features

- Guest ordering — สั่งได้โดยไม่ต้องสมัครสมาชิก
- ราคาเครื่องเพิ่มเติมแบบมีโควตาฟรีต่อกลุ่ม ([ดูสูตร](#pricing))
- เช็คบิลด้วย `orderCode` — ไม่คืนเบอร์โทรและที่อยู่กลับไป
- Order status state machine — กันเปลี่ยนสถานะย้อนกลับ, ข้ามขั้น, และป้องกันการเกิด race condition เมื่อพนักงาน set status พร้อมกัน
- ราคาคำนวณฝั่ง server + snapshot ชื่อและราคาของเมนูกับเครื่องลงในบิล
- JWT authentication สำหรับพนักงาน — access token + refresh token (httpOnly cookie)
- Role-based access control — จัดการเมนูและออเดอร์ได้เฉพาะ `employee`
- Input validation
- Security headers (helmet) + CORS allowlist จาก env
- Rate limiting ต่อ IP — `/auth` (นับเฉพาะที่ล็อกอินล้มเหลว), `/register`, `POST /order` และ `/order/findOrder` (นับเฉพาะที่ค้นไม่สำเร็จ)
- Request body size limit (10kb)
- Health check endpoint พร้อมเช็คสถานะ DB
- Docker (multi-stage, non-root) + Docker Compose
- Integration tests + CI

## API

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| `GET` | `/health` | public | 503 เมื่อยังต่อ DB ไม่ได้ |
| `POST` | `/register` | public | สร้างบัญชี role `customer` — [ตั้งเป็นพนักงาน](#employee-account) |
| `POST` | `/auth` | public | คืน access token + ตั้ง refresh cookie |
| `POST` | `/refresh` | refresh cookie | ออก access token ใบใหม่ |
| `POST` | `/logout` | refresh cookie | ลบ cookie + ลบ token ใน DB |
| `GET` | `/manageMenu` | public | เมนูทั้งหมดพร้อมกลุ่มเครื่อง |
| `POST` | `/manageMenu` | employee | เพิ่มเมนู ใส่ `optionGroups` ได้ |
| `PUT` | `/manageMenu/:id` | employee | แก้ชื่อและราคา ยังแก้ `optionGroups` ไม่ได้ |
| `DELETE` | `/manageMenu/:id` | employee | |
| `GET` | `/order` | employee | ออเดอร์ทั้งหมด |
| `POST` | `/order` | public | สั่งอาหาร จำกัด 100 ครั้ง/ชม. ต่อ IP |
| `POST` | `/order/findOrder` | public | เช็คบิลด้วย `{ "orderCode": "..." }` |
| `PATCH` | `/order/:id/status` | employee | **ตาม state machine** |

### Order status

```
pending ──> cooking ──> done
   │           │
   └───────────┴──> cancelled
```

เปลี่ยนข้ามขั้นหรือย้อนกลับจะได้ `409`

### Create an order

`POST /order` — `menu`, `group` และ `option` คือ `_id` ที่ได้จาก `GET /manageMenu`

```json
{
  "information": {
    "customerName": "Somchai",
    "phoneNumber": "0812345678",
    "location": "Dorm A, room 301"
  },
  "items": [
    {
      "menu": "<menuId>",
      "quantity": 2,
      "addOns": [
        { "group": "<groupId>", "option": "<optionId>", "quantity": 3 }
      ]
    }
  ]
}
```

ไม่เลือกเครื่องให้ส่ง `"addOns": []` ถ้าแต่ละจานใส่เครื่องไม่เหมือนกันให้แยกเป็นคนละรายการใน `items`

## Pricing

แต่ละเมนูมี `optionGroups` ของตัวเอง แต่ละกลุ่มกำหนด `freeQuota` (จำนวนที่รวมในราคาเมนูแล้ว) และ `unitPrice` (ราคาต่อชิ้นส่วนที่เกิน)

```
ต่อกลุ่ม   = max(จำนวนที่เลือก − freeQuota, 0) × unitPrice
ต่อรายการ  = (ราคาเมนู + ผลรวมทุกกลุ่ม) × จำนวนจาน
```

ตัวอย่าง: เมนูราคา 35 บาท กลุ่มเครื่องฟรี 2 อย่าง ส่วนที่เกินชิ้นละ 5 บาท สั่ง 2 จาน เลือกเครื่องจานละ 3 อย่าง

```
max(3 − 2, 0) × 5 = 5
(35 + 5) × 2      = 80 บาท
```

โควตาฟรีนับต่อจาน และหักจากยอดรวมของทั้งกลุ่ม ไม่ได้หักทีละชิ้น

## Getting started

### Prerequisites
- Node.js 22+
- MongoDB (Atlas หรือ local)

หรือใช้แค่ Docker ([ดูวิธีรัน](#docker))

### Installation
```bash
git clone https://github.com/izumiiu/restaurant-order-api.git
cd restaurant-order-api
npm install
```

### Environment
คัดลอก `.env.example` เป็น `.env` แล้วเติมค่า

| Variable | Required | Example |
|---|---|---|
| `DATABASE_URI` | ✅ | `mongodb+srv://...` |
| `ACCESS_TOKEN_SECRET` | ✅ | สตริงสุ่มยาวๆ |
| `REFRESH_TOKEN_SECRET` | ✅ | ต้องไม่ซ้ำกับ access secret |
| `ALLOWED_ORIGINS` | ✅ | `http://localhost:5173` (คั่นด้วย `,`) |
| `PORT` | — | ไม่ใส่ = `3500` |

### Running
เปิด 2 terminal:
```bash
npm run watch    # terminal 1 — tsc เฝ้า src/
npm run dev      # terminal 2 — nodemon เฝ้า dist/
```

### Docker

รัน API กับ MongoDB พร้อมกัน ต้องมีไฟล์ `.env` ก่อน (`DATABASE_URI` จะถูกแทนด้วย MongoDB ใน Compose)

```bash
docker volume create mongo-data   # ครั้งแรกครั้งเดียว
npm run docker:up
```

เช็คที่ `http://localhost:3500/health` และปิดด้วย `npm run docker:down`

### Employee account

`/register` สร้างได้เฉพาะ role `customer` เพื่อไม่ให้ใครตั้งตัวเองเป็นพนักงานได้ ต้องแก้ role ในฐานข้อมูลเอง ถ้ารันด้วย Docker ให้เปิด shell ของ MongoDB

```bash
docker compose exec shop01-mongo mongosh shop01
```

แล้วรัน

```js
db.users.updateOne({ username: "ชื่อผู้ใช้" }, { $set: { role: "employee" } })
```

จากนั้น login ใหม่เพื่อรับ token ที่มี role ใหม่

### Scripts
| | |
|---|---|
| `npm run build` | คอมไพล์ `src/` → `dist/` และตรวจ type |
| `npm start` | รันเวอร์ชันที่คอมไพล์แล้ว |
| `npm test` | รันเทสทั้งหมดหนึ่งรอบ |
| `npm run test:watch` | รันเทสแบบ watch |
| `npm run docker:up` | build และรัน API + MongoDB ด้วย Docker Compose |
| `npm run docker:down` | ปิด container โดยข้อมูลยังอยู่ |

## Testing

```bash
npm test          # รันทั้งหมดหนึ่งรอบ
npm run test:watch
```

ใช้ [Vitest](https://vitest.dev) + [Supertest](https://github.com/ladjs/supertest) +
[mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server)

เทสยิงผ่าน HTTP จริงเข้า Express app และเขียนลง MongoDB ที่รันในหน่วยความจำ
**clone มาแล้ว `npm test` ได้ทันที** ไม่ต้องมี Atlas ไม่ต้องตั้ง `.env` ไม่ต้องรัน server แยก
(เหตุผลที่เลือกวิธีนี้อยู่ใน [docs/decisions.md](docs/decisions.md))

ทุก push และ pull request เข้า `main` จะรัน `npm run build` และ `npm test` บน GitHub Actions

### Covered

ตอนนี้เทสเน้นที่ชั้น authentication / authorization เป็นหลัก — 11 เทส

| ไฟล์ | ครอบคลุม |
|---|---|
| `db.test.ts` | การเชื่อมต่อ database ในเทส |
| `health.test.ts` | `GET /health` → 200 |
| `order.test.ts` | `GET /order` — ไม่มี token 401 / customer 403 / employee 200<br>`POST /order` — ไม่ต้องมี token, บิลเปล่า 400<br>`PATCH /order/:id/status` — customer 403 |
| `register.test.ts` | สมัครสำเร็จ 201 / username ซ้ำ 409 / ไม่ส่ง body 400 / `beforeEach` ล้าง DB จริง |

### Not covered

ยังไม่ได้เขียน เรียงตามขนาดพื้นที่ที่ยังไม่ถูกตรวจ — อยู่ใน [Roadmap](#roadmap)

- **`menuController`** — ทั้งไฟล์ยังไม่มีเทสเลย เป็นส่วนที่ใหญ่ที่สุดที่ยังว่าง
- **business logic ของ `orderController`** — ตอนนี้เทสครอบคลุมเฉพาะการกันสิทธิ์ ส่วนที่ยังไม่ถูกตรวจคือ
  - state machine เปลี่ยน status ผิดลำดับ → 409
  - การคำนวณ `totalPrice` รวมโควตาฟรีของแต่ละกลุ่ม และการเก็บราคา ณ เวลาที่สั่ง
  - เมนูหรือเครื่องหมด / `menu`, `group`, `option` id ที่ไม่มีใน DB
  - ค้นบิลด้วย `orderCode`
- **`POST /refresh`** — ทั้ง flow
- **`POST /auth`** — ตอนนี้ถูกยิงทางอ้อมผ่าน helper `loginAs` เฉพาะเส้นทางที่สำเร็จ ยังไม่มีเทสกรณีรหัสผิด 401
- **`POST /logout`**
- **rate limit และ body size limit**

## Out of scope
ใน version นี้ยังไม่รวม 
- ระบบจอง
- ระบบชำระเงิน
- นับสต็อควัตถุดิบ

## Design decisions

การตัดสินใจที่ไม่ชัดในตัวเองถูกบันทึกไว้ที่ [`docs/decisions.md`](docs/decisions.md)
แต่ละรายการเก็บปัญหา ตัวเลือกที่พิจารณา เหตุผลที่เลือก และสิ่งที่ยอมแลก

- **เปิด `0.0.0.0/0` ใน IP access list ของ Atlas** — host ฟรีไม่ให้ static outbound IP
  และ Private Endpoint ต้องใช้ M10 ขึ้นไป จึงเลือกเปิดทั้งหมดโดยย้ายด่านป้องกันไปไว้ที่
  DB user ที่มีสิทธิ์เฉพาะ `readWrite` บน database ของตัวเอง พร้อมบันทึกเงื่อนไขที่จะกลับมาทบทวน

- **middleware `ensureBody`** — ตอนย้ายจากการทดสอบด้วย Postman มาเป็น Supertest เจอว่า
  `req.body` เป็น `undefined` เพราะ Postman ติด `Content-Type` ให้อัตโนมัติ แต่ Supertest ไม่ติด
  การ destructure จาก `undefined` ทำให้ทุก controller ตอบ 500 แทน 400

- **atomic design ใน setStatus** — การใช้ read-check-write แบบเดิมใน set status
  ทำให้เมื่อพนักงานกด set status พร้อมกันจะเกิด race condition
  เพราะมี gap await ระหว่าง `Order.findById()` --> `order.save()`
  ถึงแม้โอกาสกดพร้อมกันจะเกิดน้อยแต่ค่าใช้จ่ายในการแก้มันแค่โค้ดไม่กี่บรรทัด
  เลยเปลี่ยนไปใช้แนวคิดแบบ atomic ใช้ `findOneAndUpdate()` แทน
  แลกกับการ query เพิ่ม 1 ครั้งเพื่อแยก 404 และ 409 ออกจากกัน

## Roadmap
- [ ] React frontend
- [ ] Employee dashboard
  - [ ] เพิ่ม / ลบเมนู และตั้งราคาเอง (API มีแล้ว เหลือหน้าเว็บ)
  - [ ] เปิด / ปิดร้าน (ยังไม่มีทั้ง API และหน้าเว็บ)
- [x] Deployment
- [ ] เทส business logic (state machine, ราคา, `orderCode`)
- [ ] เทส menuController
- [ ] แก้ `optionGroups` ผ่าน `PUT /manageMenu/:id`
