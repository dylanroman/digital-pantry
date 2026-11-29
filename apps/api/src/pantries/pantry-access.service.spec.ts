import { ForbiddenException, NotFoundException } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service.js";
import { PantryAccessService } from "./pantry-access.service.js";

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const PANTRY = {
  pantryId: "33333333-3333-4333-8333-333333333333",
  pantryName: "Home",
  ownerId: OWNER,
};

function setup(pantry: typeof PANTRY | null) {
  const prisma = { pantry: { findFirst: jest.fn().mockResolvedValue(pantry) } };
  return {
    access: new PantryAccessService(prisma as unknown as PrismaService),
    prisma,
  };
}

describe("PantryAccessService", () => {
  it("scopes the lookup to pantries the user owns or belongs to", async () => {
    const { access, prisma } = setup(PANTRY);
    await access.requireMember(PANTRY.pantryId, MEMBER);
    expect(prisma.pantry.findFirst).toHaveBeenCalledWith({
      where: {
        pantryId: PANTRY.pantryId,
        OR: [{ ownerId: MEMBER }, { members: { some: { userId: MEMBER } } }],
      },
    });
  });

  it("returns 404 (not 403) when the user has no access", async () => {
    const { access } = setup(null);
    await expect(
      access.requireMember(PANTRY.pantryId, MEMBER),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      access.requireOwner(PANTRY.pantryId, MEMBER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("identifies the role", async () => {
    const { access } = setup(PANTRY);
    await expect(
      access.requireMember(PANTRY.pantryId, OWNER),
    ).resolves.toMatchObject({ role: "OWNER" });
    await expect(
      access.requireMember(PANTRY.pantryId, MEMBER),
    ).resolves.toMatchObject({ role: "MEMBER" });
  });

  it("requireOwner returns 403 for members", async () => {
    const { access } = setup(PANTRY);
    await expect(
      access.requireOwner(PANTRY.pantryId, MEMBER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      access.requireOwner(PANTRY.pantryId, OWNER),
    ).resolves.toMatchObject({ role: "OWNER" });
  });
});
