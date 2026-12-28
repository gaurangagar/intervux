import { NextRequest, NextResponse } from "next/server";
import prisma from "@/src/lib/backend/prisma";
import { getCurrentUser } from "@/src/lib/backend/current-user";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await params;

    const session = await prisma.session.findUnique({
      where: {
        id,
      },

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

    if (
      !session ||
      (session.sessionType === "private" &&
        session.hostId !== user.id &&
        session.participantId !== user.id)
    ) {
      return NextResponse.json(
        {
          message: "Session not found",
        },
        {
          status: 404,
        }
      );
    }

    return NextResponse.json({
      session,
    });
  } catch (error) {
    console.error(
      "Error fetching session:",
      error
    );

    return NextResponse.json(
      {
        message: "Internal Server Error",
      },
      {
        status: 500,
      }
    );
  }
}