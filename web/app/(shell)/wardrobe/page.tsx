import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/lib/currentUser";
import { wardrobeStorageMode } from "@/lib/wardrobeBlob";
import {
  getWardrobeProfile,
  isWardrobeSchemaReady,
  listImportableJarGoals,
  listWardrobeAvatars,
  listWardrobeGarments,
  listWardrobeJobs,
  listWorkerTokens,
} from "@/lib/wardrobeDb";
import { WardrobeClient } from "@/components/wardrobe/WardrobeClient";

export const dynamic = "force-dynamic";

export default async function WardrobePage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login?next=/wardrobe");

  const schemaReady = await isWardrobeSchemaReady();
  const storageMode = wardrobeStorageMode();

  if (!schemaReady) {
    return (
      <WardrobeClient
        userId={userId}
        schemaReady={false}
        storageMode={storageMode}
        initialProfile={null}
        initialAvatars={[]}
        initialGarments={[]}
        initialJarGoals={[]}
        initialJobs={[]}
        initialTokens={[]}
      />
    );
  }

  const [profile, avatars, garments, jarGoals, jobs, tokens] = await Promise.all([
    getWardrobeProfile(userId),
    listWardrobeAvatars(userId),
    listWardrobeGarments(userId),
    listImportableJarGoals(userId),
    listWardrobeJobs(userId, 20),
    listWorkerTokens(userId),
  ]);

  return (
    <WardrobeClient
      userId={userId}
      schemaReady
      storageMode={storageMode}
      initialProfile={profile}
      initialAvatars={avatars}
      initialGarments={garments}
      initialJarGoals={jarGoals}
      initialJobs={jobs}
      initialTokens={tokens}
    />
  );
}
