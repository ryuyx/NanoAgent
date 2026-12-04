import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { convertDbMessagesToCaseMessages } from "@/lib/cases/from-messages";
import {
  clearCaseWorkspace,
  populateCaseWorkspace,
} from "@/lib/cases/workspace";
import {
  createCase,
  deleteCaseById,
  getMessagesByChatId,
  listCaseLibrary,
  updateCaseById,
} from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const createCaseSchema = z.object({
  chatId: z.string().min(1).max(128),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  category: z.string().min(1).max(128),
  tags: z.array(z.string().min(1).max(40)).max(20),
});

const updateCaseSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(4000).nullable().optional(),
  category: z.string().min(1).max(128).optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
});

export async function GET() {
  try {
    await requirePlatformAdmin();
    const cases = await listCaseLibrary();
    return Response.json({ cases });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin();

    const body = (await request.json()) as unknown;
    const parsed = createCaseSchema.safeParse(body);
    if (!parsed.success) {
      return new ChatbotError(
        "bad_request:api",
        parsed.error.issues.map((i) => i.message).join("; ")
      ).toResponse();
    }

    const dbMessages = await getMessagesByChatId({ id: parsed.data.chatId });
    if (dbMessages.length === 0) {
      return new ChatbotError(
        "bad_request:api",
        "该对话没有可保存的消息"
      ).toResponse();
    }

    const created = await createCase({
      input: {
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        category: parsed.data.category,
        tags: parsed.data.tags,
        messages: convertDbMessagesToCaseMessages(dbMessages),
        chatId: parsed.data.chatId,
        createdBy: admin.userId,
      },
    });

    // Give the case its own workspace, seeded with a copy of its source chat's
    // files so it stays intact if the originating chat is later deleted.
    await populateCaseWorkspace(created.id, parsed.data.chatId);

    return Response.json({ case: created }, { status: 201 });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function DELETE(request: Request) {
  try {
    await requirePlatformAdmin();
    const url = new URL(request.url);
    const id = Number(url.searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return new ChatbotError("bad_request:api", "id required").toResponse();
    }
    await deleteCaseById(id);
    await clearCaseWorkspace(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  try {
    await requirePlatformAdmin();

    const body = (await request.json()) as unknown;
    const parsed = updateCaseSchema.safeParse(body);
    if (!parsed.success) {
      return new ChatbotError(
        "bad_request:api",
        parsed.error.issues.map((i) => i.message).join("; ")
      ).toResponse();
    }

    const { id, ...patch } = parsed.data;
    const updated = await updateCaseById(id, patch);
    return Response.json({ case: updated });
  } catch (error) {
    if (error instanceof ChatbotError) {
      return error.toResponse();
    }
    throw error;
  }
}
