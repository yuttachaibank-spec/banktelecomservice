# ระบบอัปเดตเว็บไซต์ผ่านมือถือ

ระบบหลังบ้านอยู่ที่ `/admin/` และทำงานบน Cloudflare Pages Functions โดยใช้:

- KV binding ชื่อ `SITE_CONTENT` สำหรับข้อความ ตารางบริการ ประวัติการแก้ไข และการจำกัดการลองรหัสผ่าน
- KV binding ชื่อ `SITE_MEDIA` สำหรับรูปภาพที่ระบบย่อแล้ว
- Secret `ADMIN_PASSWORD` สำหรับรหัสผ่านผู้ดูแล
- Secret `SESSION_SECRET` สำหรับเซ็นคุกกี้เข้าสู่ระบบ

## ตั้งค่า Cloudflare Pages

ใน Cloudflare Dashboard เปิดโปรเจกต์ Pages ของเว็บไซต์ แล้วไปที่ **Settings > Bindings**:

1. เพิ่ม KV namespace binding โดยตั้งชื่อตัวแปรว่า `SITE_CONTENT`
2. เพิ่ม KV namespace binding อีกชุด โดยตั้งชื่อตัวแปรว่า `SITE_MEDIA`
3. ไปที่ **Settings > Environment variables** และเพิ่มค่าลับ `ADMIN_PASSWORD`
4. เพิ่มค่าลับ `SESSION_SECRET` เป็นข้อความสุ่มยาวอย่างน้อย 32 ตัวอักษร
5. ตั้งค่าทั้ง Production และ Preview ตามที่ต้องการใช้งาน แล้ว Deploy ใหม่

ห้ามบันทึกรหัสผ่านหรือ `SESSION_SECRET` ลง Git

## การใช้งาน

1. เปิด `https://iphoneservicekpp.com/admin/` จากมือถือ
2. ใส่รหัสผ่านผู้ดูแล
3. เลือกหน้าที่ต้องการแก้ไข
4. แก้ข้อความ SEO หัวข้อ รายละเอียด รูปภาพ หรือตารางบริการ
5. กด **บันทึกและเผยแพร่**

รูปจากมือถือจะถูกย่อให้ด้านยาวไม่เกิน 1,600 พิกเซลและแปลงเป็น WebP ก่อนอัปโหลด หน้าเว็บจริงจะอ่านข้อมูลจาก KV และแทรกลง HTML ฝั่งเซิร์ฟเวอร์เพื่อให้ Search Engine อ่านเนื้อหาได้

## ความปลอดภัยและการกู้คืน

- คุกกี้เข้าสู่ระบบเป็น HttpOnly, Secure และ SameSite=Strict อายุ 12 ชั่วโมง
- ล็อกอินผิดครบ 5 ครั้งจะพักการลอง 15 นาทีต่อ IP
- ทุกครั้งที่บันทึก ระบบเก็บข้อมูลเวอร์ชันก่อนหน้าไว้ใน KV 30 วัน
- หน้า `/admin/` ตั้งค่า `noindex` และมี header ป้องกันการ index เพิ่มเติม


## SEO Auto Publishing Agent (ทดลองใช้ฉบับร่าง)

ระบบเดิมยังใช้งานได้ตามปกติ: เปิดหลังบ้าน > เขียนบทความ > SEO Agent · ฉบับร่าง

1. ให้ AI สร้างแพ็ก JSON ตามสัญญาข้อมูลด้านล่าง (ภาพจริง แปลง WebP ล่วงหน้า ไม่เกิน 1 MB/ภาพ จำนวน 1–2 ภาพ)
2. ผู้ดูแลสามารถนำเข้าไฟล์ .json ได้ทันทีในหลังบ้าน โดยไม่ต้องตั้งค่า token
3. สำหรับการส่งจาก Agent ผ่าน API ให้สร้าง token จากการสุ่มแบบ cryptographic 32 ไบต์ในรูปแบบ hex 64 ตัวอักษร เก็บ token จริงใน secret store ของ Agent เท่านั้น ตั้ง Cloudflare Pages secret ชื่อ `SEO_AGENT_TOKEN_SHA256` เป็นค่า SHA-256 hex ของ token (ไม่ใช่ token จริง) โดยใช้ token คนละชุดสำหรับ Preview และ Production แล้ว Deploy ใหม่ ห้ามใส่ token จริงใน Git, URL, แชท หรือ JavaScript ฝั่งผู้ใช้
4. Agent ที่ได้รับ token ผ่านระบบจัดเก็บค่าลับของตัวเอง POST JSON ไปยัง `/api/seo-agent/drafts` ด้วย header Authorization: Bearer <token> และ Content-Type: application/json. API นี้สร้างฉบับร่างเท่านั้น ไม่มีสิทธิ์แก้บทความเดิมหรือเผยแพร่โดยตรง
5. ตรวจสอบฉบับร่างและภาพในหลังบ้าน กดบันทึกและเผยแพร่ด้วยบัญชีผู้ดูแลที่ล็อกอินอยู่ จึงแสดงในหน้ารวมบทความและ sitemap

ตัวอย่างโครงสร้าง (ข้อมูลภาพ Base64 ต้องเป็นข้อมูล WebP จริง):
```json
{
  "version": 1,
  "slug": "iphone-ios-update-unavailable-repair-kamphaengphet",
  "title": "อัปเดต iOS แล้ว iPhone เข้าใช้งานไม่ได้",
  "category": "ซ่อม iPhone",
  "excerpt": "สรุปคำตอบโดยตรง",
  "metaDescription": "คำอธิบายสำหรับ Google",
  "body": "เนื้อหาจริงอย่างน้อย 80 ตัวอักษร ใช้ ## หัวข้อ และ ### หัวข้อย่อย ไม่ใส่ H1 ซ้ำ",
  "servicePath": "/iphone-repair/",
  "relatedLinks": [{"path": "/articles/", "label": "บทความเกี่ยวกับการซ่อม"}],
  "images": [{"filename": "iphone-ios-update.webp", "alt": "ภาพงานซ่อมจริง", "dataBase64": "<base64 WebP>"}]
}
```

- HTTP 201 หมายถึงบันทึกฉบับร่างแล้ว, 400 ข้อมูลไม่ถูกต้อง, 401 token ไม่ถูกต้อง/ยังไม่ตั้งค่า, 409 URL ซ้ำ, 503 ยังไม่ตั้งค่า KV
- ฉบับร่างเก็บแยกจากบทความเผยแพร่และไม่แสดงบน sitemap; รูปภาพอยู่ในฉบับร่างจนกดเผยแพร่
- ไม่ต้องใช้ token สำหรับการนำเข้าไฟล์จากหลังบ้านที่ล็อกอินอยู่
- ระบบสร้าง Article/Service Schema และ Internal Link จากหน้าที่อนุญาต; ไม่รับ HTML/สคริปต์จากแพ็ก
- ใน Cloudflare KV การเปลี่ยนแปลงอาจใช้เวลาสักครู่จึงเห็นทุกพื้นที่; draft API ไม่ได้เชื่อม ChatGPT โดยอัตโนมัติ ต้องมี client ที่ได้รับอนุญาตและเก็บ token อย่างปลอดภัย
- ทดสอบบน Preview ด้วย KV ที่แยกจาก Production ก่อน merge/deploy
