import { NextRequest, NextResponse } from "next/server";
import prisma from "@/src/lib/backend/prisma";
import { getCurrentUser } from "@/src/lib/backend/current-user";

export async function GET(_req: NextRequest) {
    try {
        const user = await getCurrentUser();
        if (!user) {
            return NextResponse.json(
                { message: "Unauthorized" },
                { status: 401 }
            );
        }

        const sessions = await prisma.session.findMany({
            where: {
                status: "completed",

                OR: [
                    {
                        hostId: user.id,
                    },
                    {
                        participantId: user.id,
                    },
                ],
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

            orderBy: {
                createdAt: "desc",
            },

            take: 20,
        });

        return NextResponse.json({
            sessions,
        });
    } catch (error) {
        console.error(
            "Error fetching recent sessions:",
            error
        );

        return NextResponse.json(
            {
                message: "Internal Server Error",
            },
            { status: 500 }
        );
    }
}