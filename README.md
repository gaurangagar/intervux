# Intervux

A real-time collaborative coding interview and AI mock interview platform built with Next.js, Socket.IO, Stream Video/Chat, Prisma/PostgreSQL, and Groq.

## Demo

- **Live Demo:** `https://intervux.vercel.app/`

## Screenshots

- `[Add Dashboard screenshot here]`
- `[Add Live Peer Session screenshot here]`
- `[Add AI Mock Interview & Report screenshot here]`

## Features

- **Live Peer Coding Sessions (`/session/[id]`)**
  - Create public sessions visible on the dashboard or private invite-only sessions sent by email (`/api/sessions/invite`, `/join/[token]`).
  - Atomic seat claiming on both public and invite-token join endpoints.
  - Real-time collaborative Monaco editor syncing code (`code-change`), language (`language-change`), and execution output (`code-run-result`) over Socket.IO.
  - Authenticated Socket.IO server verifying Clerk tokens and checking session host/participant membership in Prisma.
  - Built-in video call and chat powered by Stream Video and Stream Chat.
  - Live `participant-joined` updates and `session-ended` redirects without refreshing, plus initial code/language sync for newly joined participants.
- **Post-Session Feedback & Email Reports**
  - Hosts can submit structured ratings (`problemSolving`, `communication`, `codeQuality`, `timeManagement`, `overallImpression`).
  - Generates an AI performance report and emails it via Nodemailer (Gmail SMTP).
- **AI Mock Interviews (`/mock-interview`)**
  - Start role/experience/type-based interviews with optional resume upload and parsing.
  - Interactive interview chat using browser Speech Recognition and Speech Synthesis, plus a Monaco code editor and execution panel for `Technical` interviews.
  - Interview history (`/mock-interview/history`) and generated performance reports (`/mock-interview/report/[id]`).
- **Practice Problems (`/problems`, `/problem/[id]`)**
  - 5 built-in coding problems (`Two Sum`, `Reverse String`, `Valid Palindrome`, `Maximum Subarray`, `Container With Most Water`) with starter code and expected output.
  - Execute code in `C++`, `JavaScript`, `Python`, or `Java` via an authenticated `/api/execute` route backed by JDoodle.

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Auth:** Clerk (`@clerk/nextjs`, `@clerk/backend`, Svix webhook sync)
- **Database:** PostgreSQL with Prisma 6 (`@prisma/client`, `@prisma/extension-accelerate`)
- **Real-Time Sync:** Socket.IO (`socket-server/server.ts`, runs on port `3001`)
- **Video & Chat:** Stream Video React SDK & Stream Chat
- **Editor & UI:** Monaco Editor (`@monaco-editor/react`), `react-resizable-panels`, `react-markdown`, `lucide-react`, `react-hot-toast`
- **AI:** LangChain + Groq (`llama-3.3-70b-versatile`)
- **Code Execution:** JDoodle REST API
- **Email:** Nodemailer (`smtp.gmail.com`)

## Architecture

```mermaid
flowchart LR
  Client["Next.js Client (App Router)"]
  API["Next.js API Routes (/api/*)"]
  Socket["Socket.IO Server (port 3001)"]
  DB["PostgreSQL (Prisma)"]
  Clerk["Clerk Auth & Webhooks"]
  Stream["Stream Video & Chat"]
  Groq["Groq LLM (LangChain)"]
  JDoodle["JDoodle Execute API"]
  SMTP["Gmail SMTP (Nodemailer)"]

  Client -->|"HTTPS + Clerk token/cookies"| API
  Client -->|"WebSocket + Clerk token"| Socket
  Client -->|"WebRTC & Messaging"| Stream
  API --> DB
  API --> Clerk
  API --> Stream
  API --> Groq
  API --> JDoodle
  API --> SMTP
  Socket -->|"verifyToken"| Clerk
  Socket -->|"Room & host/participant checks"| DB
```

## Environment Variables

Copy `.sampleenv` to `.env` and fill in the required values:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for Prisma |
| `NODE_ENV` | Environment (`development` / `production`) |
| `JDOODLE_CLIENT_ID` | JDoodle API client ID for `/api/execute` |
| `JDOODLE_CLIENT_SECRET` | JDoodle API client secret for `/api/execute` |
| `GROQ_API_KEY` | Groq API key for AI mock interviews and reports |
| `STREAM_API_KEY` | Stream server API key |
| `STREAM_API_SECRET` | Stream server API secret |
| `GMAIL_USER` | Gmail sender address for Nodemailer |
| `GMAIL_APP_PASSWORD` | Gmail app password for Nodemailer |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `CLERK_SECRET_KEY` | Clerk secret key (used by API routes and Socket.IO server) |
| `CLERK_WEBHOOK_SECRET` | Svix signing secret for `/api/webhooks/clerk` |
| `NEXT_PUBLIC_API_URL` | Base URL of the Next.js app (e.g. `http://localhost:3000`) |
| `NEXT_PUBLIC_STREAM_API_KEY` | Stream public API key for the browser client |
| `NEXT_PUBLIC_APP_URL` | Public app URL used when building links |
| `NEXT_PUBLIC_SOCKET_URL` | Socket.IO server URL (e.g. `http://localhost:3001`) |

## Local Setup

1. **Install dependencies** (also runs `prisma generate` via `postinstall`):

   ```bash
   npm ci
   ```

2. **Configure environment variables:**

   ```bash
   cp .sampleenv .env
   ```

   Fill in all values in `.env`.

3. **Push the Prisma schema to PostgreSQL:**

   ```bash
   npx prisma db push
   ```

4. **Start the Next.js app and Socket.IO server together:**

   ```bash
   npm run dev
   ```

   - Next.js app runs on `http://localhost:3000`
   - Socket.IO server runs on port `3001` (can also be run standalone with `npm run socket`)
   - Note: `socket-server/server.ts` currently allows CORS from `http://localhost:3000`.
