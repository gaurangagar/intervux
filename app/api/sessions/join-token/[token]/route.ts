import { NextRequest, NextResponse } from "next/server";
import prisma from "@/src/lib/backend/prisma";
import { chatClient } from "@/src/lib/backend/stream";
import { getCurrentUser } from "@/src/lib/backend/current-user";

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        const user = await getCurrentUser();

        if (!user) {
            return NextResponse.json(
                { message: "Unauthorized" },
                { status: 401 }
            );
        }

        const { token } = await params;

        const session = await prisma.session.findUnique({
            where: {
                inviteToken: token,
            },
        });

        if (!session) {
            return NextResponse.json(
                {
                    message:
                        "Invalid or expired invite link",
                },
                {
                    status: 404,
                }
            );
        }

        if (session.status !== "active") {
            return NextResponse.json(
                {
                    message:
                        "This session has already ended",
                },
                {
                    status: 400,
                }
            );
        }

        if (session.hostId === user.id) {
            return NextResponse.json(
                {
                    message:
                        "You are the host of this session",
                },
                {
                    status: 400,
                }
            );
        }

        const userEmail = user.email
            .toLowerCase()
            .trim();

        if (
            userEmail !==
            session.inviteeEmail?.toLowerCase().trim()
        ) {
            return NextResponse.json(
                {
                    message:
                        "Please log in with the email address that was invited.",
                },
                {
                    status: 403,
                }
            );
        }

        if (!session.participantId) {
            const claimed = await prisma.session.updateMany({
                where: {
                    id: session.id,
                    participantId: null,
                },
                data: {
                    participantId: user.id,
                },
            });

            if (claimed.count === 0) {
                const refreshedSession = await prisma.session.findUnique({
                    where: {
                        id: session.id,
                    },
                    select: {
                        participantId: true,
                    },
                });

                if (refreshedSession?.participantId === user.id) {
                    return NextResponse.json({
                        sessionId: session.id,
                    });
                }

                return NextResponse.json(
                    {
                        message: "Session is full",
                    },
                    {
                        status: 409,
                    }
                );
            }

            try {
                const channel = chatClient.channel(
                    "messaging",
                    session.callId
                );

                await channel.addMembers([
                    user.clerkId,
                ]);
            } catch (error) {
                console.error(
                    "Failed to add Stream member:",
                    error
                );
            }
        } else if (
            session.participantId !== user.id
        ) {
            return NextResponse.json(
                {
                    message: "Session is full",
                },
                {
                    status: 409,
                }
            );
        }

        return NextResponse.json({
            sessionId: session.id,
        });
    } catch (error) {
        console.error(
            "Error joining private session:",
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