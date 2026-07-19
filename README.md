# GATE99 Backend — MongoDB Atlas Version

Ye backend `Code.gs` (Google Apps Script) ka replacement hai. `db-connector.js`
(admin.html / index.html / dashboard.html me use hota hai) ko **bilkul koi
change nahi karni** — bas Admin Panel ke "Database Management" screen me
jo URL paste karte the (Code.gs `/exec` link), uski jagah is naye backend
ka URL paste karna hai.

Har "table" (Admin Logs, Students, Courses, ...) yahan ek MongoDB
**collection** hai — bilkul waise jaise pehle har Google Sheet tab ek
"table" thi.

---

## PART 1 — MongoDB Atlas M0 (free cluster) banayein

1. **Account banayein / login karein**
   [https://www.mongodb.com/cloud/atlas/register](https://www.mongodb.com/cloud/atlas/register) par jaake free account banayein (ya existing se login karein).

2. **Naya Project banayein**
   Left sidebar > "Projects" > **New Project** > naam do (e.g. `GATE99`) > Next > Create Project.

3. **Cluster banayein (M0 — free tier)**
   - Project ke andar **"Build a Database"** click karein.
   - **M0 (Free)** tier select karein.
   - Cloud provider aur region choose karein (jo aapke users ke sabse paas ho, e.g. Mumbai `ap-south-1`).
   - Cluster ka naam de sakte hain (e.g. `Gate99Cluster`) > **Create**.

4. **Database User banayein**
   - Setup wizard "Security Quickstart" dikhayega.
   - **Username + Password** wala authentication choose karein.
   - Ek strong password generate/type karein aur **kahin safe save kar lein** (ye `.env` me jaayega).
   - **Create User**.

5. **Network Access — IP whitelist**
   - Same wizard me "Where would you like to connect from?" step aayega.
   - Development/testing ke liye: **Add My Current IP Address**, aur agar backend ko Render/Railway jaisi service par deploy karenge (jinka IP fix nahi hota), toh ek aur entry add karein: **Allow Access from Anywhere** (`0.0.0.0/0`).
     > Ye production ke liye ideal nahi hai (security-wise), lekin free-tier + serverless hosting ke saath sabse practical option hai. Baad me apne hosting provider ke fixed outbound IPs whitelist kar sakte hain agar wo available hon.
   - **Finish and Close**.

6. **Connection string copy karein**
   - Cluster ke "Connect" button par click karein > **Drivers** choose karein.
   - Driver: Node.js, Version: 6.x (ya latest) select karein.
   - Ek connection string milegi jaisi:
     ```
     mongodb+srv://<username>:<password>@gate99cluster.xxxxx.mongodb.net/?retryWrites=true&w=majority
     ```
   - `<username>` aur `<password>` ko step 4 wale credentials se replace karein.
   - `mongodb.net/` ke turant baad database ka naam add karein, e.g. `.../gate99?retryWrites=true...` — isse Atlas pehli baar write hone par khud `gate99` naam ka database bana dega.

Bas — Atlas M0 taiyaar hai.

---

## PART 2 — Backend local pe chalayein (test karne ke liye)

1. Is folder (`gate99-backend/`) ko apne computer par le jaayein — Node.js installed hona chahiye (v18+).
2. Terminal me:
   ```bash
   cd gate99-backend
   npm install
   cp .env.example .env
   ```
3. `.env` file khol ke fill karein:
   - `MONGODB_URI` — Part 1, Step 6 wali connection string.
   - `SMTP_USER` / `SMTP_PASS` — OTP email bhejne ke liye. Gmail use kar rahe hain toh:
     Google Account > Security > 2-Step Verification (on karein) > **App Passwords** > 16-character password banega, wahi `SMTP_PASS` me daalein (apna normal Gmail password nahi).
4. Server start karein:
   ```bash
   npm start
   ```
   `GATE99 backend chal raha hai: http://localhost:3000` dikhna chahiye.
5. Browser me test karein: `http://localhost:3000/?action=ping` — agar
   `{"status":"ok","dbName":"gate99","tables":[]}` jaisa response mile, connection sahi hai.

---

## PART 3 — Kahin deploy karein (taaki Admin Panel se pahunch sake)

Local server sirf aapke computer tak seemit hai — Admin Panel (jo browser
me kahin bhi khula ho) tak pahunchne ke liye isse internet par deploy
karna hoga. Free options:

### Render.com (sabse aasan)
1. Is `gate99-backend` folder ko ek GitHub repo me push karein (`.env`
   **push mat karein** — sirf `.env.example`).
2. [render.com](https://render.com) par login > **New > Web Service** > apna GitHub repo select karein.
3. Settings:
   - Build Command: `npm install`
   - Start Command: `npm start`
4. **Environment** tab me `.env` ke saare variables manually add karein (`MONGODB_URI`, `SMTP_USER`, etc).
5. Deploy hone ke baad Render ek URL dega jaisa: `https://gate99-backend.onrender.com`

### Railway.app (isi tarah)
1. [railway.app](https://railway.app) > New Project > Deploy from GitHub repo.
2. Variables tab me `.env` values daalein.
3. Deploy hone ke baad ek public URL milega.

> Free-tier Render/Railway services kabhi-kabhi "sleep" ho jaati hain
> agar kuch der traffic na aaye — pehla request thoda slow ho sakta hai,
> normal hai.

---

## PART 4 — Admin Panel me connect karein

1. Deploy hui backend URL copy karein (e.g. `https://gate99-backend.onrender.com`).
2. `admin.html` kholein > **Database Management** > "Link a Database":
   - **Label**: kuch bhi (e.g. `GATE99 Mongo DB`)
   - **Database URL**: wahi deployed URL paste karein.
3. **Test & Connect** click karein — agar sab sahi hai, tables list (khaali) dikhegi.

Bas — ab poora Admin Panel (Courses, Students, Feedback, sab kuch)
isi MongoDB Atlas backend se baat karega, `db-connector.js` me koi
change ki zaroorat nahi.

---

## Important notes / limitations

- **Feedback external Google Sheet**: Original `Code.gs` feedback ko admin-linked
  external Google Sheet me likh sakta tha. Is Node backend se external Sheet
  me **likhna** possible nahi hai (Google OAuth chahiye hota) — feedback
  hamesha local `Feedback` collection me save hoga. PYQ test sheets sirf
  **padhna** (`getPyqSheet`) abhi bhi kaam karta hai, bas sheet ko
  "Anyone with the link" share hona chahiye.
- **Passwords**: `passwordHash` abhi bhi SHA-256 hai (jaisa Code.gs me tha) —
  agar aage chal ke aur security chahiye toh `src/hash.js` ko `bcrypt` se
  replace kar sakte hain.
- **`0.0.0.0/0` network access**: agar aap chahte hain ki sirf aapka
  backend hi Atlas se baat kare, apne hosting provider ke static
  outbound IPs (agar milte hon) whitelist karein instead of "Anywhere".
