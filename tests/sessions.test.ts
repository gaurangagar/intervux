import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockAuth = vi.hoisted(() => vi.fn());
const mockUserFindUnique = vi.hoisted(() => vi.fn());
const mockSessionFindUnique = vi.hoisted(() => vi.fn());
const mockSessionFindMany = vi.hoisted(() => vi.fn());
const mockSessionUpdate = vi.hoisted(() => vi.fn());
const mockSessionUpdateMany = vi.hoisted(() => vi.fn());
const mockAddMembers = vi.hoisted(() => vi.fn());
const mockChannelDelete = vi.hoisted(() => vi.fn());
const mockChannel = vi.hoisted(() =>
  vi.fn(() => ({
    addMembers: mockAddMembers,
    delete: mockChannelDelete,
  }))
);
const mockCallDelete = vi.hoisted(() => vi.fn());
const mockVideoCall = vi.hoisted(() =>
  vi.fn(() => ({
    delete: mockCallDelete,
  }))
);

vi.mock("@clerk/nextjs/server", () => ({
  auth: mockAuth,
}));

vi.mock("@/src/lib/backend/prisma", () => ({
  default: {
    user: {
      findUnique: mockUserFindUnique,
    },
    session: {
      findUnique: mockSessionFindUnique,
      findMany: mockSessionFindMany,
      update: mockSessionUpdate,
      updateMany: mockSessionUpdateMany,
    },
  },
}));

vi.mock("@/src/lib/backend/stream", () => ({
  chatClient: {
    channel: mockChannel,
  },
  streamClient: {
    video: {
      call: mockVideoCall,
    },
  },
}));

import { POST as joinPublicSession } from "@/app/api/sessions/[id]/join/route";
import { POST as joinByToken } from "@/app/api/sessions/join-token/[token]/route";
import { GET as getSessionById } from "@/app/api/sessions/[id]/route";
import { GET as getActiveSessions } from "@/app/api/sessions/active/route";
import { POST as endSession } from "@/app/api/sessions/[id]/end/route";

const hostUser = {
  id: "user_host",
  clerkId: "clerk_host",
  name: "Host User",
  email: "host@example.com",
  profileImage: "",
};

const guestUser = {
  id: "user_guest",
  clerkId: "clerk_guest",
  name: "Guest User",
  email: "guest@example.com",
  profileImage: "",
};

const outsiderUser = {
  id: "user_outsider",
  clerkId: "clerk_outsider",
  name: "Outsider User",
  email: "outsider@example.com",
  profileImage: "",
};

function makeRequest(url: string, method = "POST") {
  return new NextRequest(url, { method });
}

describe("POST /api/sessions/[id]/join", () => {
  beforeEach(() => {
    mockAuth.mockResolvedValue({ userId: guestUser.clerkId });
    mockUserFindUnique.mockResolvedValue(guestUser);
  });

  it("returns 401 when signed out", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    const res = await joinPublicSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/join"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(401);
  });

  it("rejects private sessions with 403", async () => {
    mockSessionFindUnique.mockResolvedValue({
      id: "sess_1",
      sessionType: "private",
      status: "active",
      hostId: hostUser.id,
      participantId: null,
      callId: "call_1",
    });

    const res = await joinPublicSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/join"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(403);
    expect(mockSessionUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects the host joining their own session with 400", async () => {
    mockAuth.mockResolvedValue({ userId: hostUser.clerkId });
    mockUserFindUnique.mockResolvedValue(hostUser);
    mockSessionFindUnique.mockResolvedValue({
      id: "sess_1",
      sessionType: "public",
      status: "active",
      hostId: hostUser.id,
      participantId: null,
      callId: "call_1",
    });

    const res = await joinPublicSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/join"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(400);
    expect(mockSessionUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 409 when atomic seat claim fails (race lost)", async () => {
    mockSessionFindUnique.mockResolvedValue({
      id: "sess_1",
      sessionType: "public",
      status: "active",
      hostId: hostUser.id,
      participantId: null,
      callId: "call_1",
    });
    mockSessionUpdateMany.mockResolvedValue({ count: 0 });

    const res = await joinPublicSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/join"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(409);
    expect(mockSessionUpdateMany).toHaveBeenCalledWith({
      where: { id: "sess_1", participantId: null },
      data: { participantId: guestUser.id },
    });
    expect(mockAddMembers).not.toHaveBeenCalled();
  });

  it("claims the seat atomically and adds the Stream member", async () => {
    const updatedSession = {
      id: "sess_1",
      sessionType: "public",
      status: "active",
      hostId: hostUser.id,
      participantId: guestUser.id,
      callId: "call_1",
      host: hostUser,
      participant: guestUser,
    };

    mockSessionFindUnique
      .mockResolvedValueOnce({
        id: "sess_1",
        sessionType: "public",
        status: "active",
        hostId: hostUser.id,
        participantId: null,
        callId: "call_1",
      })
      .mockResolvedValueOnce(updatedSession);
    mockSessionUpdateMany.mockResolvedValue({ count: 1 });
    mockAddMembers.mockResolvedValue({});

    const res = await joinPublicSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/join"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ session: updatedSession });
    expect(mockChannel).toHaveBeenCalledWith("messaging", "call_1");
    expect(mockAddMembers).toHaveBeenCalledWith([guestUser.clerkId]);
  });
});

describe("POST /api/sessions/join-token/[token]", () => {
  const privateSession = {
    id: "sess_priv",
    sessionType: "private",
    status: "active",
    hostId: hostUser.id,
    participantId: null,
    inviteeEmail: " Guest@Example.com ",
    inviteToken: "tok_123",
    callId: "call_priv",
  };

  beforeEach(() => {
    mockAuth.mockResolvedValue({ userId: guestUser.clerkId });
    mockUserFindUnique.mockResolvedValue(guestUser);
  });

  it("returns 401 when signed out", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );

    expect(res.status).toBe(401);
  });

  it("returns 403 when email does not match inviteeEmail", async () => {
    mockAuth.mockResolvedValue({ userId: outsiderUser.clerkId });
    mockUserFindUnique.mockResolvedValue(outsiderUser);
    mockSessionFindUnique.mockResolvedValue(privateSession);

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );

    expect(res.status).toBe(403);
    expect(mockSessionUpdateMany).not.toHaveBeenCalled();
  });

  it("claims the seat atomically for matching invitee (case-insensitive)", async () => {
    mockSessionFindUnique.mockResolvedValue(privateSession);
    mockSessionUpdateMany.mockResolvedValue({ count: 1 });
    mockAddMembers.mockResolvedValue({});

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ sessionId: "sess_priv" });
    expect(mockSessionUpdateMany).toHaveBeenCalledWith({
      where: { id: "sess_priv", participantId: null },
      data: { participantId: guestUser.id },
    });
    expect(mockAddMembers).toHaveBeenCalledWith([guestUser.clerkId]);
  });

  it("allows the existing participant to rejoin without re-claiming", async () => {
    mockSessionFindUnique.mockResolvedValue({
      ...privateSession,
      participantId: guestUser.id,
    });

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ sessionId: "sess_priv" });
    expect(mockSessionUpdateMany).not.toHaveBeenCalled();
    expect(mockAddMembers).not.toHaveBeenCalled();
  });

  it("returns 409 when atomic seat claim fails (race lost)", async () => {
    mockSessionFindUnique.mockResolvedValue(privateSession);
    mockSessionUpdateMany.mockResolvedValue({ count: 0 });

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );

    expect(res.status).toBe(409);
    expect(mockAddMembers).not.toHaveBeenCalled();
  });

  it("returns 409 when another participant already holds the seat", async () => {
    mockSessionFindUnique.mockResolvedValue({
      ...privateSession,
      participantId: "user_someone_else",
    });

    const res = await joinByToken(
      makeRequest("http://localhost:3000/api/sessions/join-token/tok_123"),
      { params: Promise.resolve({ token: "tok_123" }) }
    );

    expect(res.status).toBe(409);
    expect(mockSessionUpdateMany).not.toHaveBeenCalled();
  });
});

describe("Session permission checks", () => {
  it("GET /api/sessions/[id] returns 401 when signed out", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    const res = await getSessionById(
      makeRequest("http://localhost:3000/api/sessions/sess_1", "GET"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(401);
  });

  it("GET /api/sessions/[id] hides private sessions from non-members (404)", async () => {
    mockAuth.mockResolvedValue({ userId: outsiderUser.clerkId });
    mockUserFindUnique.mockResolvedValue(outsiderUser);
    mockSessionFindUnique.mockResolvedValue({
      id: "sess_priv",
      sessionType: "private",
      hostId: hostUser.id,
      participantId: guestUser.id,
    });

    const res = await getSessionById(
      makeRequest("http://localhost:3000/api/sessions/sess_priv", "GET"),
      { params: Promise.resolve({ id: "sess_priv" }) }
    );

    expect(res.status).toBe(404);
  });

  it("GET /api/sessions/[id] allows participant and omits inviteToken/inviteeEmail from select", async () => {
    const privateSession = {
      id: "sess_priv",
      sessionType: "private",
      hostId: hostUser.id,
      participantId: guestUser.id,
    };
    mockAuth.mockResolvedValue({ userId: guestUser.clerkId });
    mockUserFindUnique.mockResolvedValue(guestUser);
    mockSessionFindUnique.mockResolvedValue(privateSession);

    const res = await getSessionById(
      makeRequest("http://localhost:3000/api/sessions/sess_priv", "GET"),
      { params: Promise.resolve({ id: "sess_priv" }) }
    );

    expect(res.status).toBe(200);
    const queryArg = mockSessionFindUnique.mock.calls[0][0];
    expect(queryArg.select).toBeDefined();
    expect(queryArg.select.inviteToken).toBeUndefined();
    expect(queryArg.select.inviteeEmail).toBeUndefined();
  });

  it("GET /api/sessions/active returns 401 when signed out", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    const res = await getActiveSessions();

    expect(res.status).toBe(401);
  });

  it("GET /api/sessions/active excludes private sessions", async () => {
    mockAuth.mockResolvedValue({ userId: guestUser.clerkId });
    mockUserFindUnique.mockResolvedValue(guestUser);
    mockSessionFindMany.mockResolvedValue([]);

    const res = await getActiveSessions();

    expect(res.status).toBe(200);
    expect(mockSessionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "active",
          sessionType: { not: "private" },
        },
      })
    );
  });

  it("POST /api/sessions/[id]/end returns 401 when signed out", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    const res = await endSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/end"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(401);
  });

  it("POST /api/sessions/[id]/end returns 403 for non-host", async () => {
    mockAuth.mockResolvedValue({ userId: guestUser.clerkId });
    mockUserFindUnique.mockResolvedValue(guestUser);
    mockSessionFindUnique.mockResolvedValue({
      id: "sess_1",
      status: "active",
      hostId: hostUser.id,
      participantId: guestUser.id,
      callId: "call_1",
      host: hostUser,
      participant: guestUser,
    });

    const res = await endSession(
      makeRequest("http://localhost:3000/api/sessions/sess_1/end"),
      { params: Promise.resolve({ id: "sess_1" }) }
    );

    expect(res.status).toBe(403);
    expect(mockCallDelete).not.toHaveBeenCalled();
    expect(mockChannelDelete).not.toHaveBeenCalled();
    expect(mockSessionUpdate).not.toHaveBeenCalled();
  });
});
