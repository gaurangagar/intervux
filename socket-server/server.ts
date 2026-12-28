import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";
import { verifyToken } from "@clerk/backend";
import prisma from "../src/lib/backend/prisma";

const port = Number(process.env.PORT) || 3001;
const allowedOrigin =
  process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

const httpServer = createServer();

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigin,
    methods: ["GET", "POST"],
  },
});

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;

    if (typeof token !== "string" || !token) {
      return next(new Error("Unauthorized"));
    }

    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });

    if (!payload?.sub) {
      return next(new Error("Unauthorized"));
    }

    socket.data.clerkId = payload.sub;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

io.on("connection", (socket) => {
  const isInRoom = (sessionId: unknown): sessionId is string =>
    typeof sessionId === "string" &&
    sessionId !== socket.id &&
    socket.rooms.has(sessionId);

  socket.on("join-session", async (sessionId) => {
    if (typeof sessionId !== "string" || !sessionId) return;

    try {
      const session = await prisma.session.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          problem: true,
          difficulty: true,
          hostId: true,
          participantId: true,
          status: true,
          callId: true,
          sessionType: true,
          feedback: true,
          createdAt: true,
          updatedAt: true,
          host: {
            select: {
              id: true,
              name: true,
              email: true,
              profileImage: true,
              clerkId: true,
            },
          },
          participant: {
            select: {
              id: true,
              name: true,
              email: true,
              profileImage: true,
              clerkId: true,
            },
          },
        },
      });

      if (!session) return;

      const clerkId = socket.data.clerkId;
      const isParticipant = session.participant?.clerkId === clerkId;
      if (session.host.clerkId !== clerkId && !isParticipant) {
        return;
      }

      socket.join(sessionId);

      if (isParticipant) {
        socket.to(sessionId).emit("participant-joined", session);
      }
    } catch (error) {
      console.error("Failed to authorize join-session:", error);
    }
  });

  socket.on("session-ended", async (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;

    try {
      const session = await prisma.session.findUnique({
        where: { id: payload.sessionId },
        select: {
          status: true,
          host: { select: { clerkId: true } },
        },
      });

      if (
        !session ||
        session.host.clerkId !== socket.data.clerkId ||
        session.status !== "completed"
      ) {
        return;
      }

      socket.to(payload.sessionId).emit("session-ended");
    } catch (error) {
      console.error("Failed to authorize session-ended:", error);
    }
  });

  socket.on("code-change", (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;
    socket.to(payload.sessionId).emit("code-change", payload.code);
  });

  socket.on("language-change", (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;
    socket.to(payload.sessionId).emit("language-change", payload.language);
  });

  socket.on("code-run-result", (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;
    socket.to(payload.sessionId).emit("code-run-result", payload.output);
  });

  socket.on("participant-exited-fullscreen", (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;
    socket.to(payload.sessionId).emit("participant-exited-fullscreen");
  });

  socket.on("participant-rejected-fullscreen", (payload) => {
    if (!payload || !isInRoom(payload.sessionId)) return;
    socket.to(payload.sessionId).emit("participant-rejected-fullscreen");
  });
});

httpServer.listen(port, () => {
  console.log(`Socket server running on port ${port}`);
});