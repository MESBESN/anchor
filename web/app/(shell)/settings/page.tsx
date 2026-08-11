import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { RepeatIcon } from "@/components/icons";
import { NotificationSetting } from "@/components/NotificationSetting";
import { LogoutButton } from "@/components/LogoutButton";
import { ProfilePictureUpload } from "@/components/ProfilePictureUpload";
import { ThemeSetting } from "@/components/ThemeSetting";
import { getCurrentUserId } from "@/lib/currentUser";
import { getUserById } from "@/lib/db";
import { isAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  const user = await getUserById(userId);
  const admin = await isAdmin(userId);

  return (
    <>
      <PageHeader title="Settings" description="Your account, picture, and notifications." />

      <section className="settings-section">
        <div className="text-section-heading">Profile</div>
        <div className="settings-section-body">
          <ProfilePictureUpload initialUrl={user?.profile_picture_url ?? null} />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Appearance</div>
        <div className="settings-section-body">
          <ThemeSetting />
        </div>
      </section>

      <section className="settings-section">
        <div className="text-section-heading">Notifications</div>
        <div className="settings-section-body">
          <NotificationSetting vapidPublicKey={process.env.VAPID_PUBLIC_KEY} />
        </div>
      </section>

      {admin ? (
        <section className="settings-section">
          <div className="text-section-heading">Admin</div>
          <div className="settings-section-body">
            <Link href="/settings/reviews" className="settings-row settings-row-link">
              <div className="settings-row-icon">
                <RepeatIcon />
              </div>
              <div className="settings-row-text">
                <div className="text-body" style={{ fontWeight: 600 }}>
                  Review queue
                </div>
                <p className="text-description">
                  What is pending, what the log derives, and the two clocks between them.
                </p>
              </div>
            </Link>
          </div>
        </section>
      ) : null}

      <section className="settings-section">
        <div className="text-section-heading">Account</div>
        <div className="settings-section-body">
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                {user?.email}
              </div>
              <p className="text-description">
                Signed in by email — the phone app signs in with the same email and code.
              </p>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="text-body" style={{ fontWeight: 600 }}>
                Sign out
              </div>
              <p className="text-description">End this browser session.</p>
            </div>
            <LogoutButton />
          </div>
        </div>
      </section>
    </>
  );
}
