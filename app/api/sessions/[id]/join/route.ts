import { NextRequest, NextResponse } from "next/server";
import prisma from "@/src/lib/backend/prisma";
import { chatClient } from "@/src/lib/backend/stream";
import { getCurrentUser } from "@/src/lib/backend/current-user";

export async function POST(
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
        });

        if (!session) {
            return NextResponse.json(
                {
                    message: "Session not found",
                },
                {
                    status: 404,
                }
            );
        }

        if (session.sessionType === "private") {
            return NextResponse.json(
                {
                    message:
                        "Private sessions can only be joined via invite link",
                },
                {
                    status: 403,
                }
            );
        }

        if (session.status !== "active") {
            return NextResponse.json(
                {
                    message:
                        "Cannot join a completed session",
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
                        "Host cannot join their own session as participant",
                },
                {
                    status: 400,
                }
            );
        }

        if (session.participantId) {
            return NextResponse.json(
                {
                    message: "Session is full",
                },
                {
                    status: 409,
                }
            );
        }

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
            return NextResponse.json(
                {
                    message: "Session is full",
                },
                {
                    status: 409,
                }
            );
        }

        const updatedSession =
            await prisma.session.findUnique({
                where: {
                    id: session.id,
                },

                include: {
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

        return NextResponse.json({
            session: updatedSession,
        });
    } catch (error) {
        console.error(
            "Error joining session:",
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